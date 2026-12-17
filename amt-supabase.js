/* AMT Warehouse - Supabase data layer (v1)
 * Loads authoritative master data and stock balances from Supabase.
 * Stock writes are performed only through the existing database RPCs.
 */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'https://abzjkwzbxstlvcxkvxep.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_pUaMchvFlefj17f8AhtlVQ_wvOxhSWY';
  const client = global.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  function assertOk(result, label) {
    if (result.error) throw new Error((label ? label + ': ' : '') + result.error.message);
    return result.data;
  }

  function operationId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') return global.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  async function loadMasterData() {
    const [warehouses, categories, products, units, balances, thresholds, priceHistory] = await Promise.all([
      client.from('warehouses').select('id,name').order('name'),
      client.from('categories').select('id,name,sort_order,is_archived').order('sort_order').order('name'),
      client.from('products').select('id,name,company,category_id,is_archived,created_at,selling_price,price_updated_at,notes').order('name'),
      client.from('product_units').select('id,product_id,unit_name,is_archived,selling_price').order('unit_name'),
      client.from('stock_balances').select('product_id,warehouse_id,unit_id,quantity'),
      client.from('low_stock_settings').select('product_id,warehouse_id,unit_id,threshold'),
      client.from('product_price_history').select('id,product_id,unit_id,old_price,new_price,changed_at').order('changed_at',{ascending:false})
    ]);

    const wh = assertOk(warehouses, 'Warehouse ဖတ်မရပါ');
    const cats = assertOk(categories, 'Category ဖတ်မရပါ');
    const prods = assertOk(products, 'Product ဖတ်မရပါ');
    const us = assertOk(units, 'Unit ဖတ်မရပါ');
    const bs = assertOk(balances, 'Stock Balance ဖတ်မရပါ');
    const ls = assertOk(thresholds, 'Low Stock Settings ဖတ်မရပါ');
    const ph = assertOk(priceHistory, 'Price History ဖတ်မရပါ');

    return {
      warehouses: wh,
      categories: cats.map(c => ({ id: c.id, name: c.name, archived: c.is_archived })),
      products: prods.map(p => ({
        id: p.id,
        name: p.name,
        company: p.company,
        categoryId: p.category_id,
        archived: p.is_archived,
        createdAt: p.created_at,
        sellingPrice: p.selling_price === null ? null : Number(p.selling_price),
        priceUpdatedAt: p.price_updated_at,
        notes: p.notes || '',
        units: us.filter(u => u.product_id === p.id).map(u => ({
          id: u.id,
          name: u.unit_name,
          archived: u.is_archived,
          price: u.selling_price === null || u.selling_price === undefined ? (p.selling_price === null ? null : Number(p.selling_price)) : Number(u.selling_price)
        }))
      })),
      balances: bs,
      priceHistory: ph,
      thresholds: ls.map(x => ({
        productId: x.product_id,
        unitId: x.unit_id,
        warehouseId: x.warehouse_id,
        qty: Number(x.threshold)
      }))
    };
  }

  async function refreshBalances() {
    const result = await client.from('stock_balances').select('product_id,warehouse_id,unit_id,quantity');
    return assertOk(result, 'Stock Balance ပြန်ဖတ်မရပါ');
  }

  async function stockInOut({ operation_id, operation_type, warehouse_id, items }) {
    return assertOk(await client.rpc('record_stock_in_out', {
      p_operation_id: operation_id,
      p_operation_type: operation_type,
      p_warehouse_id: warehouse_id,
      p_items: items.map(x => ({
        product_id: x.product_id,
        unit_id: x.unit_id,
        quantity: x.quantity
      })),
      p_allow_negative: false
    }), 'Stock သိမ်းမရပါ');
  }

  async function stockInOutWithDetails({ operation_id, warehouse_id, items, supplier_name, transaction_date, notes }) {
    return assertOk(await client.rpc('record_stock_in_out_with_details', {
      p_operation_id: operation_id,
      p_operation_type: 'STOCK_IN',
      p_warehouse_id: warehouse_id,
      p_items: items.map(x => ({
        product_id: x.product_id,
        unit_id: x.unit_id,
        quantity: x.quantity,
        supplier_name: x.supplier_name || null,
        selling_price: x.selling_price === undefined ? null : x.selling_price
      })),
      p_supplier_name: supplier_name || null,
      p_transaction_date: transaction_date,
      p_notes: notes || null
    }), 'Stock In အသေးစိတ်နှင့်အတူ သိမ်းမရပါ');
  }

  async function openingStock({ operation_id, items }) {
    const result = assertOk(await client.rpc('record_opening_stock', {
      p_operation_id: operation_id,
      p_items: items.map(x => ({
        product_id: x.product_id,
        unit_id: x.unit_id,
        warehouse_id: x.warehouse_id,
        quantity: x.quantity
      }))
    }), 'Opening Stock သိမ်းမရပါ');

    // Stock is idempotent by operation_id. If a price save fails, retrying
    // the same draft will not duplicate stock and can finish the price updates.
    for (const item of items) {
      if (item.selling_price !== undefined && item.selling_price !== null) {
        await saveUnitPrice(item.product_id, item.unit_id, item.selling_price);
      }
    }
    return result;
  }

  async function transfer({ operation_id, from_warehouse_id, to_warehouse_id, items }) {
    return assertOk(await client.rpc('transfer_stock', {
      p_operation_id: operation_id,
      p_from_warehouse_id: from_warehouse_id,
      p_to_warehouse_id: to_warehouse_id,
      p_items: items.map(x => ({
        product_id: x.product_id,
        unit_id: x.unit_id,
        quantity: x.quantity
      }))
    }), 'Stock Transfer သိမ်းမရပါ');
  }

  async function correctStock({ operation_id, warehouse_id, items, reason }) {
    return assertOk(await client.rpc('correct_stock', {
      p_operation_id: operation_id,
      p_warehouse_id: warehouse_id,
      p_items: items.map(x => ({
        product_id: x.product_id,
        unit_id: x.unit_id,
        quantity: x.quantity
      })),
      p_reason: reason || null
    }), 'Adjustment သိမ်းမရပါ');
  }

  async function history({
    product_id = null,
    warehouse_id = null,
    operation_type = null,
    limit = 500,
    offset = 0
  } = {}) {
    const rows = assertOk(await client.rpc('get_stock_history', {
      p_product_id: product_id,
      p_warehouse_id: warehouse_id,
      p_operation_type: operation_type,
      p_limit: limit,
      p_offset: offset
    }), 'History ဖတ်မရပါ');
    const ids = [...new Set(rows.map(x => x.record_id).filter(Boolean))];
    if (!ids.length) return rows;
    const [metadata, lineMetadata] = await Promise.all([
      client.from('stock_records')
        .select('id,supplier_name,transaction_date,notes')
        .in('id', ids),
      client.from('stock_record_items')
        .select('record_id,product_id,unit_id,warehouse_id,supplier_name,selling_price')
        .in('record_id', ids)
    ]);
    const records = assertOk(metadata, 'Stock In အသေးစိတ်ဖတ်မရပါ');
    const lines = assertOk(lineMetadata, 'Stock In လိုင်းအသေးစိတ်ဖတ်မရပါ');
    const byId = new Map(records.map(x => [x.id, x]));
    const lineKey = x => [x.record_id, x.product_id, x.unit_id, x.warehouse_id || ''].join('|');
    const byLine = new Map(lines.map(x => [lineKey(x), x]));
    return rows.map(x => {
      const record = byId.get(x.record_id) || {};
      const line = byLine.get(lineKey(x)) || {};
      return {
        ...x,
        ...record,
        ...line,
        supplier_name: line.supplier_name || record.supplier_name || null
      };
    });
  }

  async function lowStock() {
    return assertOk(await client.rpc('get_low_stock_items', {}), 'Low Stock ဖတ်မရပါ');
  }

  async function operationStatus(operationId) {
    return assertOk(
      await client.from('stock_records')
        .select('operation_type')
        .eq('operation_id', operationId)
        .maybeSingle(),
      'Operation အခြေအနေ စစ်မရပါ'
    );
  }

  async function addCategory(name) {
    return assertOk(
      await client.rpc('add_category', {
        p_name: name,
        p_sort_order: 0
      }),
      'Category ထည့်မရပါ'
    );
  }

  async function addProduct(name, categoryId, company = null) {
    return assertOk(
      await client.rpc('add_product', {
        p_name: name,
        p_category_id: categoryId,
        p_company: company
      }),
      'Product ထည့်မရပါ'
    );
  }

  async function addUnit(productId, unitName) {
    return assertOk(
      await client.rpc('add_product_unit', {
        p_product_id: productId,
        p_unit_name: unitName
      }),
      'Unit ထည့်မရပါ'
    );
  }

  async function updateProduct(productId, name, categoryId, company = null) {
    return assertOk(
      await client.rpc('update_product', {
        p_product_id: productId,
        p_name: name,
        p_category_id: categoryId,
        p_company: company
      }),
      'Product ပြင်မရပါ'
    );
  }

  async function saveProductDetails(productId, sellingPrice, notes) {
    return assertOk(
      await client.rpc('save_product_details', {
        p_product_id: productId,
        p_selling_price: sellingPrice,
        p_notes: notes || null
      }),
      'Product အသေးစိတ် သိမ်းမရပါ'
    );
  }

  async function saveUnitPrice(productId, unitId, sellingPrice) {
    return assertOk(
      await client.rpc('save_unit_price', {
        p_product_id: productId,
        p_unit_id: unitId,
        p_selling_price: sellingPrice
      }),
      'Unit ရောင်းဈေး သိမ်းမရပါ'
    );
  }

  async function archiveProduct(productId, archived) {
    return assertOk(
      await client.rpc('set_product_archived', {
        p_product_id: productId,
        p_is_archived: archived
      }),
      'Product အခြေအနေပြောင်းမရပါ'
    );
  }

  async function archiveUnit(unitId, archived) {
    return assertOk(
      await client.rpc('set_product_unit_archived', {
        p_unit_id: unitId,
        p_is_archived: archived
      }),
      'Unit အခြေအနေပြောင်းမရပါ'
    );
  }

  async function saveThreshold({
    product_id,
    warehouse_id,
    unit_id,
    threshold
  }) {
    return assertOk(
      await client.rpc('set_low_stock_threshold', {
        p_product_id: product_id,
        p_warehouse_id: warehouse_id,
        p_unit_id: unit_id,
        p_threshold: threshold
      }),
      'Threshold သိမ်းမရပါ'
    );
  }

  global.AMT_API = Object.freeze({
    operationId,
    loadMasterData,
    refreshBalances,
    stockInOut,
    stockInOutWithDetails,
    openingStock,
    transfer,
    correctStock,
    history,
    lowStock,
    operationStatus,
    addCategory,
    addProduct,
    addUnit,
    updateProduct,
    saveProductDetails,
    saveUnitPrice,
    archiveProduct,
    archiveUnit,
    saveThreshold
  });

})(window);
