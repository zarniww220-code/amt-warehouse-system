/* AMT Warehouse Management System - Supabase-connected Admin UI */
'use strict';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DRAFT_KEY = 'amt_warehouse_drafts_v2';
const today = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yangon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const get = type => parts.find(x => x.type === type)?.value || '';
  return get('year')+'-'+get('month')+'-'+get('day');
};
let db = {warehouses:[],categories:[],products:[],balances:[],thresholds:[],drafts:loadDrafts()};
let currentWh = null, currentCat = null, inMode = 'supplier', histFilter = 'all';

function loadDrafts(){ try { return JSON.parse(localStorage.getItem(DRAFT_KEY)) || {}; } catch { return {}; } }
function saveDraftStore(){ localStorage.setItem(DRAFT_KEY, JSON.stringify(db.drafts)); }
function toast(message){ $('toast').textContent=message; $('toast').classList.add('show'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>$('toast').classList.remove('show'),2800); }
function fail(error){ console.error(error); toast(error?.message || 'လုပ်ဆောင်မှု မအောင်မြင်ပါ။ ပြန်စမ်းပါ။'); }
function whName(id){ return db.warehouses.find(x=>x.id===id)?.name || '—'; }
function catName(id){ return db.categories.find(x=>x.id===id)?.name || '—'; }
function product(id){ return db.products.find(x=>x.id===id); }
function unit(id){ for(const p of db.products){const u=p.units.find(x=>x.id===id);if(u)return u;} return null; }
function balance(pid,uid,wid){ const r=db.balances.find(x=>x.product_id===pid&&x.unit_id===uid&&x.warehouse_id===wid); return Number(r?.quantity || 0); }
function opt(items,empty='ရွေးပါ'){ return '<option value="">'+empty+'</option>'+items.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join(''); }
function activeProducts(){ return db.products.filter(p=>!p.archived); }
function activeCats(){ return db.categories.filter(c=>!c.archived); }
function activeUnits(pid){ return product(pid)?.units.filter(u=>!u.archived) || []; }
function productHasStock(p,wid){ return p.units.some(u=>!u.archived && balance(p.id,u.id,wid)>0); }
// A product belongs to a warehouse once a balance row exists there.
// Keep it listed even when its quantity reaches zero; never show it in other warehouses.
function productInWarehouse(p,wid){ return db.balances.some(r=>r.product_id===p.id&&r.warehouse_id===wid); }
function preserveSelect(id, html){ const el=$(id), old=el.value; el.innerHTML=html; if([...el.options].some(o=>o.value===old))el.value=old; }

async function refreshData(){
  const data=await AMT_API.loadMasterData();
  db.warehouses=data.warehouses; db.categories=data.categories; db.products=data.products;
  db.balances=data.balances; db.priceHistory=data.priceHistory||[]; db.thresholds=data.thresholds;
  initSelects(); renderHome();
  if($('products').classList.contains('active'))renderProducts();
  if($('balance').classList.contains('active'))renderBalance();
  if($('history').classList.contains('active'))renderHistory();
  if($('lowstock').classList.contains('active'))renderLow();
  if(currentWh && $('warehouse').classList.contains('active'))renderWarehouseCats();
}

// A committed transaction must remain a success even if the follow-up data refresh fails.
async function refreshAfterCommit(){
  try{await refreshData();return true;}
  catch(error){console.warn('Transaction committed, but refreshing the latest data failed.',error);return false;}
}
function initSelects(){
  const wh=opt(db.warehouses);
  ['inWarehouse','outWarehouse','fromWh','toWh','balanceWh','lowWh'].forEach(id=>preserveSelect(id,wh));
  preserveSelect('historyWh','<option value="">အားလုံး</option>'+wh);
  preserveSelect('newProductCategory',opt(activeCats()));
  renderBulkProductEntry();
  const pu=activeProducts().flatMap(p=>activeUnits(p.id).map(u=>({id:p.id+'|'+u.id,name:p.name+' — '+u.name})));
  preserveSelect('lowProduct',opt(pu));
  if(!$('inWarehouse').value)$('inWarehouse').value=db.warehouses[0]?.id||'';
  if(!$('outWarehouse').value)$('outWarehouse').value=db.warehouses[0]?.id||'';
  if(!$('balanceWh').value)$('balanceWh').value=db.warehouses[0]?.id||'';
  if(!$('fromWh').value)$('fromWh').value=db.warehouses[0]?.id||'';
  if(!$('toWh').value)$('toWh').value=db.warehouses[1]?.id||'';
  if(!$('lowWh').value)$('lowWh').value=db.warehouses[0]?.id||'';
  if(!$('inDate').value)$('inDate').value=today();
}
function showPage(id){
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  $(id).classList.add('active'); window.scrollTo(0,0);
  if(id==='products')renderProducts();
  if(id==='balance')renderBalance();
  if(id==='history')renderHistory();
  if(id==='lowstock')renderLow();
  if(id==='stockin')restoreDraft('in');
  if(id==='stockout')restoreDraft('out');
  if(id==='transfer')restoreDraft('transfer');
}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>showPage(b.dataset.page));
document.querySelectorAll('[data-back]').forEach(b=>b.onclick=()=>showPage('dashboard'));

function renderHome(){
  $('warehouseHome').innerHTML=db.warehouses.map(w=>'<button class="warehouseRow" data-wh="'+w.id+'"><span class="ico">⌂</span><span><span class="wname">'+esc(w.name)+'</span><div class="wmy">ဂိုဒေါင်လက်ကျန်နှင့် Category များကြည့်ရန်</div></span><span class="view">VIEW DETAILS ›</span></button>').join('');
  document.querySelectorAll('[data-wh]').forEach(b=>b.onclick=()=>openWarehouse(b.dataset.wh));
}
function openWarehouse(id){
  currentWh=id; $('warehouseTitle').textContent=whName(id); $('warehouseSearch').value='';
  $('categoryProducts').classList.add('hidden'); $('warehouseProductDetail').classList.add('hidden');
  $('warehouseCategories').classList.remove('hidden'); renderWarehouseCats(); showPage('warehouse');
}
function renderWarehouseCats(){
  const cats=activeCats().filter(c=>db.products.some(p=>!p.archived&&p.categoryId===c.id&&productInWarehouse(p,currentWh)));
  $('warehouseCategories').innerHTML=cats.length?cats.map(c=>{
    const count=db.products.filter(p=>!p.archived&&p.categoryId===c.id&&productInWarehouse(p,currentWh)).length;
    return '<div class="listItem"><div class="main"><strong>'+esc(c.name)+'</strong><div class="sub">'+count+' Products with stock</div></div><button class="secondary small" data-cat="'+c.id+'">ကြည့်ရန် ›</button></div>';
  }).join(''):'<div class="empty">ဒီဂိုဒေါင်တွင် လက်ကျန်ရှိသော Category မရှိသေးပါ။</div>';
  document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>openCategory(b.dataset.cat));
}
function openCategory(id){
  currentCat=id; $('categoryProducts').classList.remove('hidden'); $('warehouseCategories').classList.add('hidden');
  $('warehouseProductDetail').classList.add('hidden'); renderCategoryProducts();
}
function renderCategoryProducts(){
  const q=$('warehouseSearch').value.trim().toLowerCase();
  const ps=activeProducts().filter(p=>p.categoryId===currentCat&&productInWarehouse(p,currentWh)&&(!q||[p.name,catName(p.categoryId),...activeUnits(p.id).map(u=>u.name)].some(v=>String(v||'').toLocaleLowerCase().includes(q))));
  $('categoryProducts').innerHTML='<div class="btnrow"><button class="secondary small" id="backCats">‹ Category များ</button></div><h3>'+esc(catName(currentCat))+'</h3>'+
    (ps.map(p=>'<div class="listItem"><div class="main"><strong>'+esc(p.name)+'</strong><div class="sub" style="color:var(--yellow);font-weight:700">'+priceText(p)+'</div></div><button class="secondary small" data-detail="'+p.id+'">အသေးစိတ်</button></div>').join('')||'<div class="empty">ပစ္စည်းမရှိပါ။</div>');
  $('backCats').onclick=()=>{$('categoryProducts').classList.add('hidden');$('warehouseCategories').classList.remove('hidden');};
  document.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>showProductDetail(b.dataset.detail));
}
function priceText(p){
  const rows=(p.units||[]).filter(u=>!u.archived&&u.price!==null&&u.price!==undefined);
  return rows.length?rows.map(u=>u.name+': '+Number(u.price).toLocaleString('en-US')+' ကျပ်').join(' · '):(p.sellingPrice===null?'ဈေးနှုန်း မသတ်မှတ်ရသေး':Number(p.sellingPrice).toLocaleString('en-US')+' ကျပ်');
}
function yangonDate(value, withTime=false){
  if(!value)return '—';
  const d=new Date(value);
  const opts=withTime
    ? {timeZone:'Asia/Yangon',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true}
    : {timeZone:'Asia/Yangon',day:'2-digit',month:'2-digit',year:'numeric'};
  return new Intl.DateTimeFormat('en-GB',opts).format(d);
}
function yangonDateKey(value){
  if(!value)return '';
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Yangon',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
  const get=type=>parts.find(x=>x.type===type)?.value||'';
  return get('year')+'-'+get('month')+'-'+get('day');
}
function showProductDetail(id){
  const p=product(id); if(!p)return;
  $('warehouseProductDetail').classList.remove('hidden'); $('categoryProducts').classList.add('hidden');
  const history=(db.priceHistory||[]).filter(x=>x.product_id===p.id);
  const units=activeUnits(p.id);
  $('warehouseProductDetail').innerHTML=
    '<div class="btnrow"><button class="secondary small" id="backProducts">‹ Product များ</button></div>'+
    '<h3>'+esc(p.name)+'</h3>'+
    '<div class="sectionTitle" style="margin-top:18px">Unit အလိုက် ရောင်းဈေး</div>'+
    (units.map(u=>'<div class="listItem"><div class="main"><strong>'+esc(u.name)+'</strong><div class="sub">လက်ရှိဈေး · '+(u.price===null||u.price===undefined?'မသတ်မှတ်ရသေး':Number(u.price).toLocaleString('en-US')+' ကျပ်')+'</div></div><button class="secondary small" data-edit-unit-price="'+esc(u.id)+'">ဈေးပြင်ရန်</button></div>').join('')||'<div class="sub">အသုံးပြုနိုင်သော Unit မရှိပါ။</div>')+
    '<div class="sectionTitle" style="margin-top:18px">လက်ကျန်အရေအတွက်</div>'+
    units.map(u=>'<div class="listItem"><div class="main"><strong>'+esc(u.name)+'</strong></div><b style="color:var(--yellow)">'+balance(p.id,u.id,currentWh)+' '+esc(u.name)+'</b></div>').join('')+
    '<div class="sectionTitle" style="margin-top:18px">Date / Time</div><div class="sub">'+yangonDate(p.priceUpdatedAt||p.createdAt,true)+'</div>'+
    '<div class="sectionTitle" style="margin-top:18px">မှတ်ချက် / ဖော်ပြချက်</div>'+
    '<textarea id="productNotes" rows="4" placeholder="ကိုယ်ကြိုက်တဲ့ မှတ်ချက်ကို ရေးနိုင်ပါတယ်">'+esc(p.notes||'')+'</textarea>'+
    '<div class="btnrow"><button id="saveProductNotes">မှတ်ချက် သိမ်းမည်</button></div>'+
    '<div class="btnrow"><button class="secondary small" id="togglePriceHistory">Price History ကြည့်ရန် ('+history.length+')</button></div>'+
    '<div id="productPriceHistory" class="hidden">'+(history.map(h=>'<div class="listItem"><div class="main"><strong>'+esc(unit(h.unit_id)?.name||'Product ဈေးနှုန်း')+' · '+(h.old_price===null?'စတင်သတ်မှတ်':Number(h.old_price).toLocaleString('en-US')+' ကျပ်')+' → '+Number(h.new_price).toLocaleString('en-US')+' ကျပ်</strong><div class="sub">'+yangonDate(h.changed_at,true)+'</div></div></div>').join('')||'<div class="sub">ဈေးနှုန်းပြောင်းလဲမှု မရှိသေးပါ။</div>')+'</div>';
  $('backProducts').onclick=()=>{$('warehouseProductDetail').classList.add('hidden');$('categoryProducts').classList.remove('hidden');};
  $('warehouseProductDetail').querySelectorAll('[data-edit-unit-price]').forEach(button=>button.onclick=async()=>{
    const selected=unit(button.dataset.editUnitPrice);
    if(!selected)return toast('Unit မတွေ့ပါ');
    const raw=prompt(selected.name+' ရဲ့ ရောင်းဈေးအသစ် (ကျပ်) ထည့်ပါ',selected.price===null||selected.price===undefined?'':String(selected.price));
    if(raw===null)return;
    if(raw.trim()==='')return toast('ရောင်းဈေး ဖြည့်ပါ');
    const value=Number(raw.replace(/,/g,''));
    if(!Number.isFinite(value)||value<0)return toast('ရောင်းဈေး မှန်ကန်စွာ ထည့်ပါ');
    try{await AMT_API.saveUnitPrice(p.id,selected.id,value);await refreshData();showProductDetail(p.id);toast('Unit ရောင်းဈေး သိမ်းပြီးပါပြီ');}catch(e){fail(e);}
  });
  $('saveProductNotes').onclick=async()=>{
    try{await AMT_API.saveProductDetails(p.id,p.sellingPrice,$('productNotes').value);await refreshData();showProductDetail(p.id);toast('မှတ်ချက် သိမ်းပြီးပါပြီ');}catch(e){fail(e);}
  };
  $('togglePriceHistory').onclick=()=> $('productPriceHistory').classList.toggle('hidden');
}
$('warehouseSearch').oninput=()=>{
  if(!$('categoryProducts').classList.contains('hidden'))return renderCategoryProducts();
  const q=$('warehouseSearch').value.trim().toLowerCase();
  if(!q)return renderWarehouseCats();
  const ps=activeProducts().filter(p=>p.name.toLowerCase().includes(q)&&productInWarehouse(p,currentWh));
  $('warehouseCategories').innerHTML=ps.map(p=>'<div class="listItem"><div class="main"><strong>'+esc(p.name)+'</strong><div class="sub">'+esc(catName(p.categoryId))+'</div></div><button class="secondary small" data-detail="'+p.id+'">အသေးစိတ်</button></div>').join('')||'<div class="empty">မတွေ့ပါ။</div>';
  document.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>showProductDetail(b.dataset.detail));
};
$('globalSearch').oninput=()=>{
  const q=$('globalSearch').value.trim().toLowerCase(),box=$('globalResults');
  if(!q){box.classList.add('hidden');return;}
  const ps=activeProducts().filter(p=>{
    const fields=[p.name,catName(p.categoryId),...activeUnits(p.id).map(u=>u.name)];
    const inNamedWarehouse=db.warehouses.some(w=>w.name.toLocaleLowerCase().includes(q)&&productInWarehouse(p,w.id));
    return fields.some(v=>String(v||'').toLocaleLowerCase().includes(q))||inNamedWarehouse;
  }); box.classList.remove('hidden');
  box.innerHTML=ps.length?'<div class="muted">ရှာဖွေမှုရလဒ် ('+ps.length+')</div>'+ps.map(p=>'<div class="result"><div class="resultTitle">'+esc(p.name)+'</div><div class="sub">'+esc(catName(p.categoryId))+'</div><div style="color:var(--yellow);font-weight:800;font-size:18px;margin:8px 0">ရောင်းဈေး · '+esc(priceText(p))+'</div><div class="balanceGrid">'+db.warehouses.map(w=>'<div class="balanceCell">'+esc(w.name)+'<b>'+activeUnits(p.id).map(u=>balance(p.id,u.id,w.id)+' '+esc(u.name)).join('<br>')+'</b></div>').join('')+'</div></div>').join(''):'<div class="empty">မတွေ့ပါ။</div>';
};

function renderProducts(){
  const q=$('productManageSearch').value.trim().toLowerCase();
  const ps=db.products.filter(p=>p.name.toLowerCase().includes(q));
  $('productManageList').innerHTML=ps.length?ps.map(p=>'<div class="listItem"><div class="main"><strong>'+esc(p.name)+(p.archived?' (Archived)':'')+'</strong><div class="sub">'+esc(catName(p.categoryId))+' · '+p.units.map(u=>esc(u.name)+(u.archived?' (Archived)':'')).join(', ')+'</div></div><div class="actions"><button class="secondary small" data-editp="'+p.id+'">ပြင်</button><button class="secondary small" data-unit="'+p.id+'">+ Unit</button><button class="'+(p.archived?'small':'danger small')+'" data-archivep="'+p.id+'">'+(p.archived?'Restore':'Archive')+'</button></div></div>').join(''):'<div class="empty">Product မရှိသေးပါ။</div>';
  document.querySelectorAll('[data-editp]').forEach(b=>b.onclick=()=>editProduct(b.dataset.editp));
  document.querySelectorAll('[data-unit]').forEach(b=>b.onclick=()=>addUnit(b.dataset.unit));
  document.querySelectorAll('[data-archivep]').forEach(b=>b.onclick=async()=>{
    try{const p=product(b.dataset.archivep);await AMT_API.archiveProduct(p.id,!p.archived);await refreshData();toast('Product အခြေအနေ ပြောင်းပြီးပါပြီ');}catch(e){fail(e);}
  });
}
$('productManageSearch').oninput=renderProducts;
bindBulkProductEntry();
$('saveNewCategory').onclick=async()=>{
  const n=$('newCategoryName').value.trim(); if(!n)return toast('Category အမည်ဖြည့်ပါ');
  if(activeCats().some(c=>c.name.toLowerCase()===n.toLowerCase()))return toast('ဒီ Category ရှိပြီးသားပါ');
  try{await AMT_API.addCategory(n);$('newCategoryName').value='';await refreshData();toast('Category ထည့်ပြီးပါပြီ');}catch(e){fail(e);}
};
$('saveNewProduct').onclick=async()=>{
  const name=$('newProductName').value.trim(),cat=$('newProductCategory').value,u=$('newProductUnit').value.trim();
  if(!name||!cat||!u)return toast('Product, Category, Unit ဖြည့်ပါ');
  if(activeProducts().some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast('Product ရှိပြီးသားပါ');
  try{
    const p=await AMT_API.addProduct(name,cat);
    try{await AMT_API.addUnit(p.product_id,u);}catch(unitError){throw new Error('Product ထည့်ပြီးပါပြီ၊ Unit ထည့်ရာတွင် မအောင်မြင်ပါ။ Product ကို ပြန်စစ်ပြီး Unit ထပ်ထည့်ပါ။ '+unitError.message);}
    $('newProductName').value='';$('newProductUnit').value='';await refreshData();toast('Product ထည့်ပြီးပါပြီ');
  }catch(e){fail(e);await refreshData();}
};

// Bulk product entry: local draft + resumable per-product/per-unit checkpoints.
const BULK_PRODUCT_DRAFT_KEY = 'amt_bulk_product_entry_v1';
function makeBulkProduct(){return {name:'',productId:null,units:[{name:'',price:'',unitId:null,priceSaved:false}],status:'pending',error:''};}
function loadBulkProductDraft(){
  try{
    const saved=JSON.parse(localStorage.getItem(BULK_PRODUCT_DRAFT_KEY)||'null');
    if(saved&&Array.isArray(saved.products)&&saved.products.length)return {
      categoryId:saved.categoryId||'',
      products:saved.products.map(p=>({
        name:String(p.name||''),productId:p.productId||null,status:p.status||'pending',error:p.error||'',
        units:Array.isArray(p.units)&&p.units.length?p.units.map(u=>({
          name:String(u.name||''),price:u.price===null||u.price===undefined?'':String(u.price),
          unitId:u.unitId||null,priceSaved:!!u.priceSaved
        })):[{name:'',price:'',unitId:null,priceSaved:false}]
      }))
    };
  }catch(error){console.warn('Bulk product draft could not be read.',error);}
  return {categoryId:'',products:[makeBulkProduct()]};
}
let bulkProductDraft=loadBulkProductDraft();
let bulkProductSaving=false;
function saveBulkProductDraft(){
  try{localStorage.setItem(BULK_PRODUCT_DRAFT_KEY,JSON.stringify(bulkProductDraft));}
  catch(error){console.warn('Bulk product draft could not be saved on this phone.',error);toast('ဖုန်းထဲ Draft သိမ်းမရပါ။ Browser နေရာလွတ်ကို စစ်ပါ။');}
}
function renderBulkProductEntry(){
  const category=$('bulkCategory'),host=$('bulkProducts');
  if(!category||!host)return;
  category.innerHTML=opt(activeCats());
  if(activeCats().some(c=>c.id===bulkProductDraft.categoryId))category.value=bulkProductDraft.categoryId;
  else if(!bulkProductDraft.categoryId&&activeCats().length===1){bulkProductDraft.categoryId=activeCats()[0].id;category.value=bulkProductDraft.categoryId;saveBulkProductDraft();}
  host.innerHTML=bulkProductDraft.products.map((p,i)=>'<div class="lineCard bulkProductCard" data-bulk-product="'+i+'">'+
    '<div class="row"><strong>ပစ္စည်း '+(i+1)+'</strong><span class="badge">'+(p.status==='saved'?'သိမ်းပြီး':p.productId?'ဆက်လက်သိမ်းရန်':'အသစ်')+'</span></div>'+
    '<div class="field"><label>Product အမည်</label><input data-bulk-name="'+i+'" value="'+esc(p.name)+'" placeholder="ပစ္စည်းအမည်" '+(bulkProductSaving||!!p.productId?'disabled':'')+'></div>'+
    (p.units||[]).map((u,j)=>'<div class="lineCard"><div class="grid2"><div class="field"><label>Unit '+(j+1)+'</label><input data-bulk-unit-name="'+i+'" data-unit-index="'+j+'" value="'+esc(u.name)+'" placeholder="ဥပမာ ပါကင်၊ အိတ်" '+(bulkProductSaving||!!u.unitId?'disabled':'')+'></div><div class="field"><label>ရောင်းဈေး (ကျပ်)</label><input data-bulk-unit-price="'+i+'" data-unit-index="'+j+'" type="number" min="0" step="0.01" value="'+esc(u.price)+'" placeholder="ဈေးနှုန်း" '+(bulkProductSaving?'disabled':'')+'></div></div>'+
    (u.priceSaved?'<div class="muted good">ရောင်းဈေး သိမ်းပြီး</div>':'')+
    (p.units.length>1?'<button class="danger small" type="button" data-bulk-remove-unit="'+i+'" data-unit-index="'+j+'" '+(bulkProductSaving||!!u.unitId?'disabled':'')+'>ဒီ Unit ဖယ်ရှားရန်</button>':'')+
    '</div>').join('')+
    '<div class="btnrow"><button class="secondary small" type="button" data-bulk-add-unit="'+i+'" '+(bulkProductSaving?'disabled':'')+'>+ Unit ထပ်ထည့်ရန်</button>'+
    (bulkProductDraft.products.length>1?'<button class="danger small" type="button" data-bulk-remove-product="'+i+'" '+(bulkProductSaving||!!p.productId?'disabled':'')+'>ပစ္စည်းဖယ်ရှားရန်</button>':'')+'</div>'+
    (p.error?'<div class="notice">'+esc(p.error)+'</div>':'')+
    '</div>').join('');
  $('bulkAddProduct').disabled=bulkProductSaving;
  $('bulkSaveAll').disabled=bulkProductSaving;
  $('bulkCategory').disabled=bulkProductSaving||bulkProductDraft.products.some(p=>!!p.productId);
  $('bulkSaveAll').textContent=bulkProductSaving?'သိမ်းဆည်းနေသည်…':'ဖြည့်ထားသမျှ သိမ်းမည်';
}
function validateBulkProductDraft(){
  if(!bulkProductDraft.categoryId||!activeCats().some(c=>c.id===bulkProductDraft.categoryId))return 'Category ရွေးချယ်ပါ။';
  if(!bulkProductDraft.products.length)return 'အနည်းဆုံး ပစ္စည်းတစ်ခု ထည့်ပါ။';
  const names=new Set();
  for(let i=0;i<bulkProductDraft.products.length;i++){
    const p=bulkProductDraft.products[i],name=p.name.trim().toLocaleLowerCase();
    if(!name)return 'ပစ္စည်း '+(i+1)+' ၏ အမည်ဖြည့်ပါ။';
    if(names.has(name))return 'တူညီသော Product အမည် ထပ်နေပါသည် — '+p.name;
    names.add(name);
    if(!p.productId&&activeProducts().some(x=>x.name.trim().toLocaleLowerCase()===name))return '“'+p.name+'” ရှိပြီးသားပါ။ ထပ်မဖန်တီးစေရန် သိမ်းခြင်းကို ရပ်ထားပါသည်။';
    if(!p.units.length)return '“'+p.name+'” တွင် Unit အနည်းဆုံးတစ်ခု လိုအပ်ပါသည်။';
    const unitNames=new Set();
    for(let j=0;j<p.units.length;j++){
      const u=p.units[j],un=u.name.trim().toLocaleLowerCase();
      if(!un)return '“'+p.name+'” ၏ Unit '+(j+1)+' အမည်ဖြည့်ပါ။';
      if(unitNames.has(un))return '“'+p.name+'” တွင် Unit အမည် ထပ်နေပါသည် — '+u.name;
      unitNames.add(un);
      if(String(u.price).trim()==='')return '“'+p.name+' / '+u.name+'” ရောင်းဈေးဖြည့်ပါ။';
      const price=Number(u.price);
      if(!Number.isFinite(price)||price<0)return 'ရောင်းဈေးသည် 0 သို့မဟုတ် 0 ထက်ကြီးရပါမည်။';
    }
  }
  return '';
}
async function saveBulkProducts(){
  if(bulkProductSaving)return;
  const validation=validateBulkProductDraft();
  if(validation){toast(validation);return;}
  bulkProductSaving=true;
  bulkProductDraft.products.forEach(p=>{p.error='';});
  saveBulkProductDraft();renderBulkProductEntry();
  const failures=[];
  try{
    for(let i=0;i<bulkProductDraft.products.length;i++){
      const p=bulkProductDraft.products[i];
      if(p.status==='saved')continue;
      try{
        if(!p.productId){
          const created=await AMT_API.addProduct(p.name.trim(),bulkProductDraft.categoryId);
          p.productId=created?.product_id||created?.id||null;
          saveBulkProductDraft();
          if(!p.productId){
            await refreshData();
            const found=activeProducts().filter(x=>x.name.trim().toLocaleLowerCase()===p.name.trim().toLocaleLowerCase()&&x.categoryId===bulkProductDraft.categoryId);
            if(found.length!==1)throw new Error('Product သိမ်းပြီးသော ID ကို အတည်မပြုနိုင်ပါ။ ထပ်မဖန်တီးဘဲ စစ်ဆေးရန် ရပ်ထားပါသည်။');
            p.productId=found[0].id;saveBulkProductDraft();
          }
        }
        let existingProduct=product(p.productId);
        if(!existingProduct){await refreshData();existingProduct=product(p.productId);}
        if(!existingProduct)throw new Error('Product ကို ပြန်ရှာမတွေ့ပါ။');
        for(const u of p.units){
          if(u.unitId)continue;
          const found=existingProduct.units.find(x=>!x.archived&&x.name.trim().toLocaleLowerCase()===u.name.trim().toLocaleLowerCase());
          if(found){u.unitId=found.id;saveBulkProductDraft();continue;}
          const createdUnit=await AMT_API.addUnit(p.productId,u.name.trim());
          u.unitId=createdUnit?.unit_id||createdUnit?.id||null;
          saveBulkProductDraft();
          if(!u.unitId){
            await refreshData();
            existingProduct=product(p.productId);
            const resolved=existingProduct?.units.find(x=>!x.archived&&x.name.trim().toLocaleLowerCase()===u.name.trim().toLocaleLowerCase());
            if(!resolved)throw new Error('Unit သိမ်းပြီးသော ID ကို အတည်မပြုနိုင်ပါ။ ထပ်မဖန်တီးဘဲ စစ်ဆေးရန် ရပ်ထားပါသည်။');
            u.unitId=resolved.id;saveBulkProductDraft();
          }
        }
        await refreshData();
        existingProduct=product(p.productId);
        if(!existingProduct)throw new Error('Product ကို ပြန်ဖတ်မရပါ။');
        for(const u of p.units){
          if(!u.unitId){
            const found=existingProduct.units.find(x=>!x.archived&&x.name.trim().toLocaleLowerCase()===u.name.trim().toLocaleLowerCase());
            if(!found)throw new Error('Unit “'+u.name+'” ကို သိမ်းပြီးနောက် ပြန်ရှာမတွေ့ပါ။');
            u.unitId=found.id;saveBulkProductDraft();
          }
          if(!u.priceSaved){
            await AMT_API.saveUnitPrice(p.productId,u.unitId,Number(u.price));
            u.priceSaved=true;saveBulkProductDraft();
          }
        }
        p.status='saved';p.error='';saveBulkProductDraft();
      }catch(error){
        p.error=error?.message||'ဒီပစ္စည်း သိမ်းမရပါ။';
        failures.push('ပစ္စည်း '+(i+1)+': '+p.error);
        saveBulkProductDraft();
      }
    }
    await refreshData();
    if(!failures.length&&bulkProductDraft.products.every(p=>p.status==='saved')){
      const keptCategory=bulkProductDraft.categoryId;
      bulkProductDraft={categoryId:keptCategory,products:[makeBulkProduct()]};
      saveBulkProductDraft();
      $('bulkSaveStatus').textContent='အားလုံး သိမ်းပြီးပါပြီ။ နောက်ထပ်ပစ္စည်းများ ဆက်ထည့်နိုင်ပါသည်။';
      toast('ပစ္စည်းများနှင့် ရောင်းဈေးများ သိမ်းပြီးပါပြီ။');
    }else{
      $('bulkSaveStatus').textContent='တချို့ပစ္စည်းများ သိမ်းပြီးပါပြီ။ မအောင်မြင်သေးသော ပစ္စည်းများကို ပြင်ပြီး ထပ်သိမ်းနိုင်ပါသည်။';
      toast('တချို့ပစ္စည်းများ မသိမ်းနိုင်သေးပါ။ အမှားပြထားသော ပစ္စည်းများကို စစ်ပါ။');
    }
  }catch(error){
    fail(error);
    $('bulkSaveStatus').textContent='အချက်အလက် ပြန်ဖတ်ရာတွင် ပြဿနာရှိပါသည်။ Draft ကို ဖုန်းထဲတွင် ထိန်းထားပါသည်။';
  }finally{
    bulkProductSaving=false;renderBulkProductEntry();
  }
}
function bindBulkProductEntry(){
  $('bulkCategory').onchange=e=>{bulkProductDraft.categoryId=e.target.value;saveBulkProductDraft();};
  $('bulkProducts').addEventListener('input',e=>{
    const el=e.target;
    if(el.dataset.bulkName!==undefined){const p=bulkProductDraft.products[Number(el.dataset.bulkName)];p.name=el.value;p.status='pending';p.error='';}
    if(el.dataset.bulkUnitName!==undefined){const p=bulkProductDraft.products[Number(el.dataset.bulkUnitName)];p.units[Number(el.dataset.unitIndex)].name=el.value;p.status='pending';p.error='';}
    if(el.dataset.bulkUnitPrice!==undefined){
      const u=bulkProductDraft.products[Number(el.dataset.bulkUnitPrice)].units[Number(el.dataset.unitIndex)];
      if(u.price!==el.value){u.price=el.value;u.priceSaved=false;bulkProductDraft.products[Number(el.dataset.bulkUnitPrice)].status='pending';bulkProductDraft.products[Number(el.dataset.bulkUnitPrice)].error='';}
    }
    saveBulkProductDraft();
  });
  $('bulkProducts').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.bulkAddUnit!==undefined){
      const p=bulkProductDraft.products[Number(b.dataset.bulkAddUnit)];p.units.push({name:'',price:'',unitId:null,priceSaved:false});p.status='pending';p.error='';
    }else if(b.dataset.bulkRemoveUnit!==undefined){
      const p=bulkProductDraft.products[Number(b.dataset.bulkRemoveUnit)];
      if(p.units[Number(b.dataset.unitIndex)]?.unitId)return; p.units.splice(Number(b.dataset.unitIndex),1);p.status='pending';p.error='';
    }else if(b.dataset.bulkRemoveProduct!==undefined){
      bulkProductDraft.products.splice(Number(b.dataset.bulkRemoveProduct),1);
    }else return;
    if(!bulkProductDraft.products.length)bulkProductDraft.products.push(makeBulkProduct());
    saveBulkProductDraft();renderBulkProductEntry();
  });
  $('bulkAddProduct').onclick=()=>{bulkProductDraft.products.push(makeBulkProduct());saveBulkProductDraft();renderBulkProductEntry();};
  $('bulkSaveAll').onclick=saveBulkProducts;
}

async function editProduct(id){
  const p=product(id),n=prompt('Product အမည်ပြင်ရန်',p.name); if(n===null||!n.trim())return;
  const c=prompt('Category အမည် (ရှိပြီးသားအမည်ထည့်ပါ)',catName(p.categoryId)); if(c===null)return;
  const found=activeCats().find(x=>x.name.toLowerCase()===c.trim().toLowerCase()); if(!found)return toast('Category မတွေ့ပါ');
  try{await AMT_API.updateProduct(id,n.trim(),found.id,p.company||null);await refreshData();toast('ပြင်ဆင်ပြီးပါပြီ');}catch(e){fail(e);}
}
async function addUnit(id){
  const p=product(id),n=prompt('Unit အမည်ထည့်ပါ'); if(!n||!n.trim())return;
  if(p.units.some(u=>u.name.toLowerCase()===n.trim().toLowerCase()))return toast('Unit ရှိပြီးသားပါ');
  try{await AMT_API.addUnit(id,n.trim());await refreshData();toast('Unit ထည့်ပြီးပါပြီ');}catch(e){fail(e);}
}

function lastInCategory(){
  const selected=[...$('inLines').querySelectorAll('.lineCategory')].map(x=>x.value).filter(Boolean);
  return selected.length?selected[selected.length-1]:'';
}
function addLine(container,type){
  const inheritedCategory=type==='in'&&container==='inLines'?lastInCategory():'';
  const el=document.createElement('div'); el.className='lineCard';
  el.innerHTML='<div class="field"><label>Category</label><select class="lineCategory">'+opt(activeCats().map(c=>({id:c.id,name:c.name})))+'</select></div><div class="field"><label>Product</label><select class="lineProduct"><option value="">အရင် Category ရွေးပါ</option></select></div><div class="grid2"><div class="field"><label>Unit</label><select class="lineUnit"><option value="">Product ရွေးပါ</option></select></div><div class="field"><label>Quantity</label><input class="lineQty" type="number" min="0.001" step="0.001" placeholder="0"></div></div>'+(type==='in'?'<div class="grid2"><div class="field"><label>ရောင်းဈေး (ကျပ်)</label><input class="linePrice" type="number" min="0" step="0.01" placeholder="ဈေးနှုန်း"></div><div class="field"><label>Supplier (လိုင်းအလိုက်)</label><input class="lineSupplier" type="text" placeholder="မဖြည့်လည်းရသည်"></div></div>':'')+'<button class="danger small removeLine">ဖယ်ရှားမည်</button>';
  const categorySelect=el.querySelector('.lineCategory');
  const productSelect=el.querySelector('.lineProduct');
  const unitSelect=el.querySelector('.lineUnit');
  const priceInput=el.querySelector('.linePrice');
  categorySelect.onchange=()=>{
    productSelect.innerHTML=opt(activeProducts().filter(p=>p.categoryId===categorySelect.value).map(p=>({id:p.id,name:p.name})),categorySelect.value?'Product ရွေးပါ':'အရင် Category ရွေးပါ');
    productSelect.value='';
    unitSelect.innerHTML='<option value="">Product ရွေးပါ</option>';
    if(priceInput)priceInput.value='';
    saveDraft(type);
  };
  productSelect.onchange=e=>{
    const us=activeUnits(e.target.value);unitSelect.innerHTML=opt(us.map(u=>({id:u.id,name:u.name})));
    if(us.length===1)unitSelect.value=us[0].id;
    const selected=unit(unitSelect.value);
    if(priceInput)priceInput.value=selected&&selected.price!==null&&selected.price!==undefined?selected.price:'';
    saveDraft(type);
  };
  el.querySelector('.lineUnit').onchange=()=>{
    const selected=unit(el.querySelector('.lineUnit').value),price=el.querySelector('.linePrice');
    if(price)price.value=selected&&selected.price!==null&&selected.price!==undefined?selected.price:'';
    saveDraft(type);
  };
  el.querySelector('.lineQty').oninput=()=>saveDraft(type);
  if(el.querySelector('.linePrice'))el.querySelector('.linePrice').oninput=()=>saveDraft(type);
  if(el.querySelector('.lineSupplier'))el.querySelector('.lineSupplier').oninput=()=>saveDraft(type);
  el.querySelector('.removeLine').onclick=()=>{el.remove();saveDraft(type);};
  $(container).appendChild(el);
  if(inheritedCategory&&activeCats().some(c=>c.id===inheritedCategory)){
    categorySelect.value=inheritedCategory;
    categorySelect.dispatchEvent(new Event('change'));
  }
  const supplierInput=el.querySelector('.lineSupplier');
  if(supplierInput)supplierInput.closest('.field')?.classList.toggle('hidden',inMode==='opening');
  return el;
}
function readDraftLines(container){
  return [...$(container).querySelectorAll('.lineCard')].map(el=>({
    categoryId:el.querySelector('.lineCategory').value,
    productId:el.querySelector('.lineProduct').value,
    unitId:el.querySelector('.lineUnit').value,
    qty:el.querySelector('.lineQty').value,
    sellingPrice:el.querySelector('.linePrice')?.value??'',
    supplierName:el.querySelector('.lineSupplier')?.value??''
  }));
}
function getLines(container){
  return readDraftLines(container).map(x=>({...x,qty:Number(x.qty),sellingPrice:x.sellingPrice===''?null:Number(x.sellingPrice)}))
    .filter(x=>x.productId&&x.unitId&&Number.isFinite(x.qty)&&x.qty>0);
}
function mergeLines(lines){
  const map=new Map();
  for(const line of lines){
    if(line.sellingPrice!==null&&(!Number.isFinite(line.sellingPrice)||line.sellingPrice<0))throw new Error('ရောင်းဈေး မှန်ကန်စွာ ထည့်ပါ');
    const key=line.productId+'|'+line.unitId;
    if(!map.has(key))map.set(key,{...line,supplierNames:line.supplierName?[line.supplierName.trim()]:[]});
    else{
      const old=map.get(key);
      if(old.sellingPrice!==null&&line.sellingPrice!==null&&old.sellingPrice!==line.sellingPrice)throw new Error('Product နဲ့ Unit တူတဲ့ လိုင်းများ၏ ရောင်းဈေး မတူပါ။ တစ်ခုတည်းဖြစ်အောင် ပြင်ပါ။');
      if(old.sellingPrice===null&&line.sellingPrice!==null)old.sellingPrice=line.sellingPrice;
      old.qty+=line.qty;
      const supplier=(line.supplierName||'').trim();
      if(supplier&&!old.supplierNames.includes(supplier))old.supplierNames.push(supplier);
    }
  }
  return [...map.values()].map(x=>({...x,supplierName:x.supplierNames.join(', ')}));
}
function draftId(d){if(!d.operationId)d.operationId=AMT_API.operationId();return d.operationId;}
function saveDraft(type){
  const container=type==='in'?'inLines':type==='out'?'outLines':'transferLines';
  const d=db.drafts[type]||{};draftId(d);d.lines=readDraftLines(container);
  if(type==='in')Object.assign(d,{mode:inMode,warehouse:$('inWarehouse').value,date:$('inDate').value,supplier:$('inSupplier').value,notes:$('inNotes').value});
  if(type==='out')d.warehouse=$('outWarehouse').value;
  if(type==='transfer')Object.assign(d,{from:$('fromWh').value,to:$('toWh').value});
  db.drafts[type]=d;saveDraftStore();
}
function restoreDraft(type){
  const d=db.drafts[type],container=type==='in'?'inLines':type==='out'?'outLines':'transferLines';
  if($(container).children.length)return;
  if(d){
    if(type==='in'){
      inMode=d.mode||'supplier';$('inWarehouse').value=d.warehouse||$('inWarehouse').value;
      $('inDate').value=d.date||today();$('inSupplier').value=d.supplier||'';$('inNotes').value=d.notes||'';
      document.querySelectorAll('#inMode button').forEach(b=>b.classList.toggle('active',b.dataset.mode===inMode));
      $('supplierFields').classList.toggle('hidden',inMode==='opening');
    }
    if(type==='out')$('outWarehouse').value=d.warehouse||$('outWarehouse').value;
    if(type==='transfer'){$('fromWh').value=d.from||$('fromWh').value;$('toWh').value=d.to||$('toWh').value;}
    for(const l of d.lines||[]){
      const el=addLine(container,type);
      const savedProduct=product(l.productId);
      const categoryId=l.categoryId||savedProduct?.categoryId||'';
      el.querySelector('.lineCategory').value=categoryId;
      el.querySelector('.lineCategory').dispatchEvent(new Event('change'));
      el.querySelector('.lineProduct').value=l.productId;
      el.querySelector('.lineProduct').dispatchEvent(new Event('change'));
      el.querySelector('.lineUnit').value=l.unitId||'';el.querySelector('.lineQty').value=l.qty??'';
      if(el.querySelector('.linePrice'))el.querySelector('.linePrice').value=l.sellingPrice??'';
      if(el.querySelector('.lineSupplier'))el.querySelector('.lineSupplier').value=l.supplierName??'';
    }
    if(!d.operationId)draftId(d);
    if(!d.lines || !d.lines.length) addLine(container,type);
    // Persist the restored unit and quantity values after change handlers have run.
    saveDraft(type);
  }else{if(type==='in')$('inDate').value=today();addLine(container,type);saveDraft(type);}
}
['in','out','transfer'].forEach(type=>{
  const c=type==='in'?'inLines':type==='out'?'outLines':'transferLines';
  $(c).addEventListener('input',()=>saveDraft(type));$(c).addEventListener('change',()=>saveDraft(type));
});
$('inMode').onclick=e=>{
  const b=e.target.closest('button[data-mode]');if(!b)return;inMode=b.dataset.mode;
  document.querySelectorAll('#inMode button').forEach(x=>x.classList.toggle('active',x===b));
  $('supplierFields').classList.toggle('hidden',inMode==='opening');
  document.querySelectorAll('#inLines .lineSupplier').forEach(input=>input.closest('.field')?.classList.toggle('hidden',inMode==='opening'));
  saveDraft('in');
};
$('addInLine').onclick=()=>addLine('inLines','in');
$('addOutLine').onclick=()=>addLine('outLines','out');
$('addTransferLine').onclick=()=>addLine('transferLines','transfer');
$('inWarehouse').onchange=()=>saveDraft('in');$('outWarehouse').onchange=()=>saveDraft('out');
$('fromWh').onchange=()=>saveDraft('transfer');$('toWh').onchange=()=>saveDraft('transfer');
$('inDate').onchange=()=>saveDraft('in');$('inSupplier').oninput=()=>saveDraft('in');$('inNotes').oninput=()=>saveDraft('in');

function review(type){
  const container=type==='in'?'inLines':type==='out'?'outLines':'transferLines';
  const rawLines=readDraftLines(container);
  const incomplete=rawLines.some(x=>{
    const touched=!!(x.productId||x.unitId||String(x.qty||'').trim());
    return touched&&(!x.productId||!x.unitId||!Number.isFinite(Number(x.qty))||Number(x.qty)<=0);
  });
  if(incomplete)return toast('အချက်အလက်မပြည့်သေးသော ပစ္စည်းလိုင်းရှိပါသည်။ ပြည့်စုံအောင်ဖြည့်ပါ သို့မဟုတ် ဖယ်ရှားပါ။');
  let lines;
  try{lines=mergeLines(getLines(container));}catch(error){return toast(error.message||'ပစ္စည်းလိုင်းကို ပြန်စစ်ပါ');}
  if(!lines.length)return toast('ပစ္စည်း၊ Unit၊ Quantity ဖြည့်ပါ');
  const warehouse=type==='in'?$('inWarehouse').value:type==='out'?$('outWarehouse').value:null;
  const from=$('fromWh').value,to=$('toWh').value;
  if(type==='transfer'&&(!from||!to||from===to))return toast('Warehouse နှစ်ခု မတူရပါ');
  if(type!=='transfer'&&!warehouse)return toast('Warehouse ရွေးပါ');
  const errors=[];
  for(const l of lines){
    const p=product(l.productId),u=unit(l.unitId);
    if(!p||!u||u.product_id&&u.product_id!==l.productId)errors.push('Product/Unit မရှိတော့ပါ');
    if(type==='out'&&l.qty>balance(l.productId,l.unitId,warehouse))errors.push((p?.name||'Product')+' လက်ကျန်မလုံလောက်ပါ');
    if(type==='transfer'&&l.qty>balance(l.productId,l.unitId,from))errors.push((p?.name||'Product')+' လက်ကျန်မလုံလောက်ပါ');
  }
  if(type==='in'&&inMode==='opening'){
    for(const l of lines)if(db.balances.some(x=>x.product_id===l.productId&&x.unit_id===l.unitId&&x.warehouse_id===warehouse))
      errors.push((product(l.productId)?.name||'Product')+' အတွက် Opening Stock စာရင်းရှိပြီးသားဖြစ်ပါသည်');
  }
  if(errors.length)return toast(errors.join(' · '));
  const target=type==='in'?'inReview':type==='out'?'outReview':'transferReview';
  const title=type==='in'?(inMode==='opening'?'Opening Stock':'Supplier Stock In'):type==='out'?'Stock Out':'Stock Transfer';
  const place=type==='transfer'?esc(whName(from))+' → '+esc(whName(to)):esc(whName(warehouse));
  const inDetails=type==='in'&&inMode==='supplier'?'<div class="notice">Stock In Date: '+esc(db.drafts.in?.date||$('inDate').value)+' · Supplier: '+esc(db.drafts.in?.supplier||'—')+(db.drafts.in?.notes?' · Notes: '+esc(db.drafts.in.notes):'')+'</div>':'';
  $(target).innerHTML='<div class="card"><h3>Confirm မလုပ်မီ စစ်ဆေးရန်</h3><div class="sub">'+title+' · '+place+'</div>'+inDetails+

    lines.map(l=>'<div class="listItem"><div class="main"><strong>'+esc(product(l.productId).name)+'</strong><div class="sub">'+esc(unit(l.unitId).name)+'</div>'+(type==='in'?'<div class="sub">ရောင်းဈေး: '+(l.sellingPrice===null?'မသတ်မှတ်ရသေး':Number(l.sellingPrice).toLocaleString('en-US')+' ကျပ်')+' · Supplier: '+esc(l.supplierName||db.drafts.in?.supplier||'—')+'</div>':'')+'</div><b>'+l.qty+'</b></div>').join('')+
    '<div class="btnrow"><button id="confirm'+type+'">Confirm & Save</button><button class="secondary" id="cancel'+type+'">ပြန်ပြင်မည်</button></div></div>';
  $('cancel'+type).onclick=()=>$(target).innerHTML='';
  $('confirm'+type).onclick=()=>confirmTransaction(type,lines,warehouse,from,to);
}
$('reviewIn').onclick=()=>review('in');$('reviewOut').onclick=()=>review('out');$('reviewTransfer').onclick=()=>review('transfer');

async function confirmTransaction(type,lines,warehouse,from,to){
  const button=$('confirm'+type);button.disabled=true;button.textContent='သိမ်းဆည်းနေပါသည်…';
  try{
    const d=db.drafts[type]||{};const operation_id=draftId(d);
    const items=lines.map(l=>({product_id:l.productId,unit_id:l.unitId,quantity:l.qty,...(type==='in'?{selling_price:l.sellingPrice,supplier_name:l.supplierName||d.supplier||null}:{})}));
    let result;
    try{
      if(type==='in'&&inMode==='opening')result=await AMT_API.openingStock({operation_id,items:items.map(x=>({...x,warehouse_id:warehouse}))});
      else if(type==='in')result=await AMT_API.stockInOutWithDetails({operation_id,warehouse_id:warehouse,items,supplier_name:d.supplier||null,transaction_date:d.date||today(),notes:d.notes||null});
      else if(type==='out')result=await AMT_API.stockInOut({operation_id,operation_type:'STOCK_OUT',warehouse_id:warehouse,items});
      else result=await AMT_API.transfer({operation_id,from_warehouse_id:from,to_warehouse_id:to,items});
    }catch(rpcError){
      // Keep the draft and its operation ID. Retrying the identical request is safe:
      // the database RPC returns its stored duplicate result when it already committed.
      throw rpcError;
    }
    if(!result?.success)throw new Error('Server က အောင်မြင်ကြောင်း အတည်မပြုပါ။ Draft ကို မဖျက်ထားပါ။');
    const container=type==='in'?'inLines':type==='out'?'outLines':'transferLines';
    $(container).innerHTML='';delete db.drafts[type];saveDraftStore();
    const refreshed=await refreshAfterCommit();
    const target=type==='in'?'inReview':type==='out'?'outReview':'transferReview';
    const refreshNotice=refreshed?'':'<div class="notice">စာရင်းကို Server မှ သိမ်းပြီးပါပြီ။ လက်ရှိ Data ကို ပြန်ရယူမရသေးပါ။ Internet ပြန်ကောင်းချိန် Refresh လုပ်ပါ။</div>';
    $(target).innerHTML='<div class="notice good">Server မှ စာရင်းသိမ်းဆည်းမှု အောင်မြင်ကြောင်း အတည်ပြုပြီးပါပြီ။ '+lines.length+' လိုင်း</div>'+refreshNotice+'<button class="secondary" id="done'+type+'">ပြီးပါပြီ</button>';
    $('done'+type).onclick=()=>$(target).innerHTML='';
    toast(result.duplicate?'ဒီလုပ်ဆောင်ချက်ကို ယခင်က သိမ်းပြီးသားဖြစ်ပါသည်။':(refreshed?'Confirm အောင်မြင်ပါသည်။':'စာရင်းသိမ်းပြီးပါပြီ။ Data ပြန်ရယူရန် Internet စစ်ဆေးပါ။'));
  }catch(e){fail(e);button.disabled=false;button.textContent='Confirm & Save';}
}
function clearDraft(type){
  const c=type==='in'?'inLines':'outLines';$(c).innerHTML='';delete db.drafts[type];saveDraftStore();
  $(type==='in'?'inReview':'outReview').innerHTML='';addLine(c,type);saveDraft(type);toast('Draft ဖျက်ပြီးပါပြီ');
}
$('clearIn').onclick=()=>clearDraft('in');$('clearOut').onclick=()=>clearDraft('out');
$('newCategoryInline').onclick=async()=>{
  const n=prompt('Category အမည်အသစ်');if(!n||!n.trim())return;
  if(activeCats().some(c=>c.name.toLowerCase()===n.trim().toLowerCase()))return toast('Category ရှိပြီးသားပါ');
  try{await AMT_API.addCategory(n.trim());await refreshData();toast('Category ထည့်ပြီးပါပြီ');}catch(e){fail(e);}
};
$('newProductInline').onclick=async()=>{
  const n=prompt('Product အမည်');if(!n||!n.trim())return;
  const cats=activeCats();if(!cats.length)return toast('အရင် Category ထည့်ပါ');
  const remembered=lastInCategory();
  let cat=remembered?cats.find(x=>x.id===remembered):null;
  if(!cat){
    const c=prompt('Category အမည် (ရှိပြီးသား)',cats[0].name);if(c===null)return;
    cat=cats.find(x=>x.name.toLowerCase()===c.trim().toLowerCase());
    if(!cat)return toast('Category မတွေ့ပါ');
  }
  const u=prompt('Unit အမည်');if(!u||!u.trim())return;
  try{
    const p=await AMT_API.addProduct(n.trim(),cat.id);
    await AMT_API.addUnit(p.product_id,u.trim());await refreshData();
    const line=addLine('inLines','in');line.querySelector('.lineCategory').value=cat.id;
    line.querySelector('.lineCategory').dispatchEvent(new Event('change'));
    line.querySelector('.lineProduct').value=p.product_id;
    line.querySelector('.lineProduct').dispatchEvent(new Event('change'));toast('Product အသစ်ထည့်ပြီးပါပြီ');
  }catch(e){fail(e);await refreshData();}
};

function renderBalance(){
  const wid=$('balanceWh').value,q=$('balanceSearch').value.trim().toLowerCase();
  const rows=activeProducts().flatMap(p=>activeUnits(p.id).map(u=>({p,u,n:balance(p.id,u.id,wid)})))
    .filter(x=>(x.n!==0||!!q)&&(!q||[x.p.name,catName(x.p.categoryId),x.u.name].some(v=>String(v||'').toLocaleLowerCase().includes(q))));
  $('balanceList').innerHTML=rows.map(x=>'<div class="listItem"><div class="main"><strong>'+esc(x.p.name)+'</strong><div class="sub">'+esc(catName(x.p.categoryId))+' · '+esc(x.u.name)+'</div></div><b style="color:var(--yellow)">'+x.n+'</b></div>').join('')||'<div class="empty">လက်ကျန်စာရင်းမရှိပါ။</div>';
  const choices=activeProducts().flatMap(p=>activeUnits(p.id).map(u=>({id:p.id+'|'+u.id,name:p.name+' — '+u.name})));
  preserveSelect('adjustProduct',opt(choices));updateAdjustmentPreview();
}
$('balanceWh').onchange=renderBalance;$('balanceSearch').oninput=renderBalance;
$('adjustProduct').onchange=updateAdjustmentPreview;$('adjustDirection').onchange=updateAdjustmentPreview;$('adjustQty').oninput=updateAdjustmentPreview;
function updateAdjustmentPreview(){
  const value=$('adjustProduct').value.split('|'),pid=value[0],uid=value[1],wid=$('balanceWh').value;
  const before=balance(pid,uid,wid),qty=Number($('adjustQty').value)||0;
  const after=$('adjustDirection').value==='increase'?before+qty:before-qty;
  $('adjustPreview').textContent=pid&&uid?'လက်ရှိ '+before+' → ပြင်ပြီးနောက် '+after+(after<0?' (လက်ကျန်အနုတ်မဖြစ်ရပါ)':''):'Product ရွေးပါ။';
}
$('confirmAdjustment').onclick=async()=>{
  const [pid,unitId]=($('adjustProduct').value||'|').split('|'),wid=$('balanceWh').value;
  const qty=Number($('adjustQty').value),reason=$('adjustReason').value.trim();
  if(!pid||!unitId||!wid||!Number.isFinite(qty)||qty<=0||!reason)return toast('Product, Quantity နှင့် အကြောင်းပြချက်ဖြည့်ပါ');
  const before=balance(pid,unitId,wid),direction=$('adjustDirection').value;
  const intentKey=[pid,unitId,wid,direction,qty,reason].join('|');let pending;
  try{pending=JSON.parse(localStorage.getItem('amt_adjust_pending_v1')||'null');}catch{}
  if(pending&&pending.intentKey!==intentKey)return toast('ယခင် Adjustment အခြေအနေ မသေချာသေးပါ။ မူလ Product၊ Quantity၊ အကြောင်းပြချက်အတိုင်း ပြန်ရွေးပြီး Retry လုပ်ပါ။');
  if(!pending){
    const target=direction==='increase'?before+qty:before-qty;
    if(target<0)return toast('လက်ကျန်ထက် ပိုလျော့၍မရပါ');
    pending={intentKey,before,target,operationId:AMT_API.operationId()};
    localStorage.setItem('amt_adjust_pending_v1',JSON.stringify(pending));
  }
  const button=$('confirmAdjustment');button.disabled=true;
  try{
    // If the first request committed but its response was lost, reuse the exact
    // saved target and operation ID so the server can return its duplicate result.
    const existing=await AMT_API.operationStatus(pending.operationId);
    if(!existing&&before!==pending.before)return toast('အခြားလုပ်ဆောင်မှုကြောင့် လက်ကျန်ပြောင်းသွားပါပြီ။ လက်ရှိလက်ကျန်ကို ပြန်စစ်ပြီး Adjustment အသစ်စတင်ပါ။');
    const result=await AMT_API.correctStock({operation_id:pending.operationId,warehouse_id:wid,items:[{product_id:pid,unit_id:unitId,quantity:pending.target}],reason});
    if(!result?.success)throw new Error('Server အတည်ပြုချက် မရရှိပါ။');
    localStorage.removeItem('amt_adjust_pending_v1');$('adjustQty').value='';$('adjustReason').value='';
    const refreshed=await refreshAfterCommit();
    renderBalance();
    toast(result.duplicate?'ဒီ Adjustment ကို ယခင်က သိမ်းပြီးသားဖြစ်ပါသည်။':(refreshed?'Adjustment သိမ်းပြီးပါပြီ။':'Adjustment ကို Server မှ သိမ်းပြီးပါပြီ။ Data ပြန်ရယူရန် Internet စစ်ဆေးပါ။'));
  }catch(e){fail(e);}finally{button.disabled=false;}
};

$('historyTabs').onclick=e=>{
  const b=e.target.closest('button[data-filter]');if(!b)return;histFilter=b.dataset.filter;
  document.querySelectorAll('#historyTabs button').forEach(x=>x.classList.toggle('active',x===b));renderHistory();
};
['historyFrom','historyTo'].forEach(id=>$(id).onchange=()=>renderHistoryView());
$('historySearch').oninput=()=>renderHistoryView();
$('historyWh').onchange=()=>renderHistory();
$('applyHistory').onclick=()=>renderHistory();
const opMap={out:'STOCK_OUT',transfer:'TRANSFER',adjust:'CORRECTION'};
let historyRows = [];
let historyOffset = 0;
let historyRequestToken = 0;
let historyLoadingMore = false;

async function renderHistory(append = false){
  const list=$('historyList'),more=$('historyMore');
  if(!append){
    historyRequestToken++;
    historyRows=[];
    historyOffset=0;
    historyLoadingMore=false;
    list.innerHTML='<div class="empty">မှတ်တမ်း ရယူနေပါသည်…</div>';
    more.classList.add('hidden');
  }else{
    if(historyLoadingMore)return;
    historyLoadingMore=true;
  }
  const token=historyRequestToken;
  more.disabled=true;
  if(append)more.textContent='ရယူနေပါသည်…';
  try{
    const wid=$('historyWh').value||null,op=opMap[histFilter]||null;
    const rows=await AMT_API.history({warehouse_id:wid,operation_type:op,limit:500,offset:historyOffset});
    if(token!==historyRequestToken)return;
    historyRows=append?historyRows.concat(rows):rows;
    historyOffset+=rows.length;
    renderHistoryView();
    more.classList.toggle('hidden',rows.length<500);
    more.textContent='နောက်ထပ်မှတ်တမ်းများ ကြည့်ရန်';
  }catch(e){
    if(token===historyRequestToken)list.innerHTML='<div class="empty">History ဖတ်မရပါ။ '+esc(e.message)+'</div>';
  }finally{
    if(token===historyRequestToken){
      historyLoadingMore=false;
      more.disabled=false;
      if(!more.classList.contains('hidden'))more.textContent='နောက်ထပ်မှတ်တမ်းများ ကြည့်ရန်';
    }
  }

}
function renderHistoryView(){
  const list=$('historyList'),more=$('historyMore');
  const q=$('historySearch').value.trim().toLocaleLowerCase();
  const from=$('historyFrom').value,to=$('historyTo').value;
  const filtered=historyRows.filter(r=>{
    const day=r.operation_type==='STOCK_IN'&&r.transaction_date
      ?String(r.transaction_date).slice(0,10)
      :yangonDateKey(r.recorded_at);
    const kind=histFilter!=='in'||r.operation_type==='STOCK_IN'||r.operation_type==='OPENING_STOCK';
    const searchable=[r.product_name,r.unit_name,r.supplier_name,r.notes,r.warehouse_name,r.from_warehouse_name,r.to_warehouse_name]
      .filter(Boolean).join(' ').toLocaleLowerCase();
    return kind&&(!from||day>=from)&&(!to||day<=to)&&(!q||searchable.includes(q));
  });
  const groups=new Map();
  for(const r of filtered){
    if(!groups.has(r.record_id))groups.set(r.record_id,[]);
    groups.get(r.record_id).push(r);
  }
  const records=[...groups.entries()];
  list.innerHTML=records.length?records.map(([id,items])=>{
    const r=items[0],name={STOCK_IN:'Stock In',STOCK_OUT:'Stock Out',OPENING_STOCK:'Opening Stock',TRANSFER:'Stock Transfer',CORRECTION:'Adjustment'}[r.operation_type]||r.operation_type;
    const place=r.operation_type==='TRANSFER'?esc(r.from_warehouse_name)+' → '+esc(r.to_warehouse_name):esc(r.warehouse_name||'—');
    const stockMeta=r.operation_type==='STOCK_IN'?(r.supplier_name?' · '+esc(r.supplier_name):'')+(r.transaction_date?' · '+esc(r.transaction_date):''):'';
    return '<div class="listItem"><div class="main"><strong>'+name+'</strong><div class="sub">'+yangonDate(r.recorded_at,true)+' · '+place+' · '+items.length+' lines'+stockMeta+'</div></div><button class="secondary small" data-hdetail="'+id+'">အသေးစိတ်</button></div>';
  }).join(''):'<div class="empty">မှတ်တမ်းမရှိပါ။</div>';
  document.querySelectorAll('[data-hdetail]').forEach(b=>b.onclick=()=>showHistoryDetail(b.dataset.hdetail,groups));
}
$('historyMore').onclick=()=>renderHistory(true);

function showHistoryDetail(id,groups){
  const items=groups.get(id)||[];if(!items.length)return;const r=items[0];
  const details=items.map(x=>'<div class="listItem"><div class="main"><strong>'+esc(x.product_name)+'</strong><div class="sub">'+esc(x.unit_name)+' · '+
    (x.operation_type==='TRANSFER'?'From '+x.source_before_quantity+' → '+x.source_after_quantity+' / To '+x.destination_before_quantity+' → '+x.destination_after_quantity:'Before '+x.before_quantity+' → After '+x.after_quantity)+
    (x.correction_reason?' · '+esc(x.correction_reason):'')+
    (x.operation_type==='STOCK_IN'?' · Supplier: '+esc(x.supplier_name||'—')+' · ရောင်းဈေး: '+(x.selling_price===null||x.selling_price===undefined?'—':Number(x.selling_price).toLocaleString('en-US')+' ကျပ်'):'')+
    '</div></div><b>'+x.quantity+'</b></div>').join('');
  const meta=r.operation_type==='STOCK_IN'?'<div class="notice">Stock In Date: '+esc(r.transaction_date||'—')+' · Supplier: '+esc(r.supplier_name||'—')+(r.notes?'<br>Notes: '+esc(r.notes):'')+'</div>':'';
  const d=document.createElement('div');d.innerHTML='<div class="card"><h3>Transaction Details</h3><div class="sub">'+yangonDate(r.recorded_at,true)+'</div>'+meta+details+'<button class="secondary" id="closeDetail">ပိတ်မည်</button></div>';
  $('historyList').prepend(d);d.querySelector('#closeDetail').onclick=()=>d.remove();
}
$('lowTabs').onclick=e=>{
  const b=e.target.closest('button[data-low]');if(!b)return;
  document.querySelectorAll('#lowTabs button').forEach(x=>x.classList.toggle('active',x===b));
  $('lowAlerts').classList.toggle('hidden',b.dataset.low!=='alerts');
  $('lowSettings').classList.toggle('hidden',b.dataset.low!=='settings');renderLow();
};
$('saveLowSetting').onclick=async()=>{
  const [pid,unitId]=($('lowProduct').value||'|').split('|'),wid=$('lowWh').value,n=Number($('lowQty').value);
  if(!pid||!unitId||!wid||!Number.isFinite(n)||n<0)return toast('အချက်အလက်ပြည့်စုံစွာဖြည့်ပါ');
  try{await AMT_API.saveThreshold({product_id:pid,warehouse_id:wid,unit_id:unitId,threshold:n});await refreshData();renderLow();toast('Threshold သိမ်းပြီးပါပြီ');}catch(e){fail(e);}
};
async function renderLow(){
  try{
    const alerts=await AMT_API.lowStock();
    $('lowAlerts').innerHTML=alerts.length?alerts.map(x=>'<div class="listItem"><div class="main"><strong>'+esc(x.product_name)+'</strong><div class="sub">'+esc(x.unit_name)+' · '+esc(x.warehouse_name)+'</div></div><div style="text-align:right"><b class="bad">'+x.current_quantity+'</b><div class="sub">Threshold '+x.alert_threshold+'</div></div></div>').join(''):'<div class="empty">Low Stock Alert မရှိပါ။</div>';
    $('lowSettingsList').innerHTML=db.thresholds.map(x=>'<div class="listItem"><div class="main"><strong>'+esc(product(x.productId)?.name||'')+' — '+esc(unit(x.unitId)?.name||'')+'</strong><div class="sub">'+esc(whName(x.warehouseId))+' · Threshold '+x.qty+'</div></div></div>').join('')||'<div class="empty">Threshold မသတ်မှတ်ရသေးပါ။</div>';
  }catch(e){$('lowAlerts').innerHTML='<div class="empty">Low Stock ဖတ်မရပါ။ '+esc(e.message)+'</div>';}
}

// Drafts are temporary on this phone. Confirmed stock data always comes from Supabase.
window.addEventListener('pagehide',()=>{
  ['in','out','transfer'].forEach(t=>{
    const c=t==='in'?'inLines':t==='out'?'outLines':'transferLines';
    if($(c).children.length)saveDraft(t);
  });
});
(async()=>{
  try{await refreshData();toast('Supabase ချိတ်ဆက်မှု အောင်မြင်ပါသည်။');}
  catch(e){fail(e);$('warehouseHome').innerHTML='<div class="notice">Database ချိတ်ဆက်မရသေးပါ။ Internet နှင့် Supabase ချိတ်ဆက်မှုကို စစ်ဆေးပါ။</div>';}
})();
setInterval(()=>{if(document.visibilityState==='visible')refreshData().catch(e=>console.warn('Background refresh failed:',e));},30000);
window.addEventListener('focus',()=>refreshData().catch(e=>console.warn('Focus refresh failed:',e)));
