/* AMT Warehouse local-only frontend adapter.
   This preview stores data only in this browser. It makes no network/database calls. */
'use strict';
(function(g){
 const KEY='amt_local_preview_data_v1';
 const id=()=>g.crypto?.randomUUID?.()||('id-'+Date.now()+'-'+Math.random().toString(16).slice(2));
 const now=()=>new Date().toISOString();
 const read=()=>{
  try{const x=JSON.parse(localStorage.getItem(KEY));if(x)return x;}catch(e){}
  const x={warehouses:[1,2,3,4].map(n=>({id:'amt-'+n,name:'AMT '+n})),categories:[],products:[],balances:[],thresholds:[],priceHistory:[],records:[],operations:[],audit:[]};
  localStorage.setItem(KEY,JSON.stringify(x));return x;
 };
 let data=read();
 const save=()=>localStorage.setItem(KEY,JSON.stringify(data));
 const clone=x=>JSON.parse(JSON.stringify(x));
 const findBal=(pid,uid,wid)=>data.balances.find(x=>x.product_id===pid&&x.unit_id===uid&&x.warehouse_id===wid);
 const qty=(pid,uid,wid)=>Number(findBal(pid,uid,wid)?.quantity||0);
 const setQty=(pid,uid,wid,n)=>{
  let b=findBal(pid,uid,wid);
  if(!b){b={product_id:pid,unit_id:uid,warehouse_id:wid,quantity:0};data.balances.push(b);}
  b.quantity=Number(n);
 };
 const product=pid=>data.products.find(x=>x.id===pid);
 const unit=uid=>data.products.flatMap(p=>p.units).find(u=>u.id===uid);
 const wh=wid=>data.warehouses.find(x=>x.id===wid)?.name||'—';
 const record=(type,warehouse,items,meta={})=>{
  const rec={record_id:id(),operation_type:type,recorded_at:now(),warehouse_id:warehouse,warehouse_name:wh(warehouse),...meta};
  data.records.unshift(...items.map(it=>({...rec,...it})));
  return rec;
 };
 const once=async(op,fn)=>{
  const old=data.operations.find(x=>x.id===op);
  if(old)return {success:true,duplicate:true,record_id:old.record_id};
  const snapshot=clone(data);let result;
  try{result=fn();data.operations.push({id:op,record_id:result.record_id});save();}
  catch(error){data=snapshot;throw error;}
  return {success:true,duplicate:false,record_id:result.record_id};
 };
 const api={
  operationId:id,
  async loadMasterData(){
   return clone({
    warehouses:data.warehouses,categories:data.categories.map(c=>({...c})),
    products:data.products.map(p=>({...p,units:p.units.map(u=>({...u}))})),
    balances:data.balances,priceHistory:data.priceHistory,thresholds:data.thresholds
   });
  },
  async refreshBalances(){return clone(data.balances);},
  async addCategory(name){
   const c={id:id(),name,archived:false};data.categories.push(c);save();return c;
  },
  async archiveCategory(categoryId,archived){
   const c=data.categories.find(x=>x.id===categoryId);if(!c)throw Error('Category မတွေ့ပါ');
   if(archived&&data.products.some(p=>!p.archived&&p.categoryId===categoryId))throw Error('အသုံးပြုနေသော Product များကို အရင် Archive လုပ်ပါ။');
   c.archived=!!archived;save();return {success:true};
  },
  async addProduct(name,categoryId,company=null){
   const p={id:id(),name,company,categoryId,archived:false,createdAt:now(),sellingPrice:null,priceUpdatedAt:null,notes:'',units:[]};
   data.products.push(p);save();return {product_id:p.id};
  },
  async addUnit(productId,unitName){
   const p=product(productId);if(!p)throw Error('Product မတွေ့ပါ');
   const u={id:id(),product_id:productId,name:unitName,archived:false,price:null};p.units.push(u);save();return u;
  },
  async updateProduct(productId,name,categoryId,company=null){
   const p=product(productId);if(!p)throw Error('Product မတွေ့ပါ');
   Object.assign(p,{name,categoryId,company});save();return {success:true};
  },
  async saveProductDetails(productId,sellingPrice,notes){
   const p=product(productId);if(!p)throw Error('Product မတွေ့ပါ');p.notes=notes||'';save();return {success:true};
  },
  async saveUnitPrice(productId,unitId,price){
   const p=product(productId),u=unit(unitId);if(!p||!u||u.product_id!==productId)throw Error('Product/Unit မတွေ့ပါ');
   const next=Number(price);if(!Number.isFinite(next)||next<0)throw Error('ရောင်းဈေး မမှန်ကန်ပါ။');
   const old=u.price===undefined?null:u.price;
   if(old!==next){data.priceHistory.unshift({id:id(),product_id:productId,unit_id:unitId,old_price:old,new_price:next,changed_at:now()});u.price=next;p.priceUpdatedAt=now();}
   save();return {success:true};
  },
  async archiveProduct(productId,archived){
   const p=product(productId);if(!p)throw Error('Product မတွေ့ပါ');p.archived=!!archived;save();return {success:true};
  },

  async archiveUnit(unitId,archived){
   const u=unit(unitId);if(!u)throw Error('Unit မတွေ့ပါ');u.archived=!!archived;save();return {success:true};
  },
  async stockInOut({operation_id,operation_type,warehouse_id,items}){
   return once(operation_id,()=>{
    const rows=[];
    for(const it of items){
     const before=qty(it.product_id,it.unit_id,warehouse_id);
     const after=operation_type==='STOCK_IN'?before+it.quantity:before-it.quantity;
     if(after<0)throw Error('လက်ကျန်မလုံလောက်ပါ။');
     setQty(it.product_id,it.unit_id,warehouse_id,after);
     rows.push({product_id:it.product_id,unit_id:it.unit_id,product_name:product(it.product_id)?.name,unit_name:unit(it.unit_id)?.name,quantity:it.quantity,before_quantity:before,after_quantity:after});
    }
    return record(operation_type,warehouse_id,rows);
   });
  },
  async stockInOutWithDetails({operation_id,warehouse_id,items,supplier_name,transaction_date,notes}){
   return once(operation_id,()=>{
    const rows=items.map(it=>{
     const before=qty(it.product_id,it.unit_id,warehouse_id),after=before+it.quantity,u=unit(it.unit_id);
     setQty(it.product_id,it.unit_id,warehouse_id,after);
     if(it.selling_price!==undefined&&it.selling_price!==null){
      const next=Number(it.selling_price);if(!Number.isFinite(next)||next<0)throw Error('ရောင်းဈေး မမှန်ကန်ပါ။');
      const old=u.price===undefined?null:u.price;
      if(old!==next){data.priceHistory.unshift({id:id(),product_id:it.product_id,unit_id:it.unit_id,old_price:old,new_price:next,changed_at:now()});u.price=next;}
     }
     return {product_id:it.product_id,unit_id:it.unit_id,product_name:product(it.product_id)?.name,unit_name:unit(it.unit_id)?.name,quantity:it.quantity,before_quantity:before,after_quantity:after,selling_price:it.selling_price??u?.price??null,supplier_name:it.supplier_name||supplier_name||null};
    });
    return record('STOCK_IN',warehouse_id,rows,{transaction_date,notes:notes||null});
   });
  },
  async openingStock({operation_id,items}){
   return once(operation_id,()=>{
    const rows=items.map(it=>{
     if(findBal(it.product_id,it.unit_id,it.warehouse_id))throw Error('Opening Stock ရှိပြီးသားဖြစ်သည်။');
     const u=unit(it.unit_id);
     if(it.selling_price!==undefined&&it.selling_price!==null){
      const next=Number(it.selling_price);if(!Number.isFinite(next)||next<0)throw Error('ရောင်းဈေး မမှန်ကန်ပါ။');
      const old=u.price===undefined?null:u.price;
      if(old!==next){data.priceHistory.unshift({id:id(),product_id:it.product_id,unit_id:it.unit_id,old_price:old,new_price:next,changed_at:now()});u.price=next;}
     }
     setQty(it.product_id,it.unit_id,it.warehouse_id,it.quantity);
     return {product_id:it.product_id,unit_id:it.unit_id,product_name:product(it.product_id)?.name,unit_name:unit(it.unit_id)?.name,quantity:it.quantity,before_quantity:0,after_quantity:it.quantity,selling_price:it.selling_price??u?.price??null};
    });
    return record('OPENING_STOCK',items[0]?.warehouse_id,rows);
   });
  },
  async transfer({operation_id,from_warehouse_id,to_warehouse_id,items}){
   return once(operation_id,()=>{
    const rows=items.map(it=>{
     const before=qty(it.product_id,it.unit_id,from_warehouse_id),dest=qty(it.product_id,it.unit_id,to_warehouse_id);
     if(before<it.quantity)throw Error('မူလဂိုဒေါင်တွင် လက်ကျန်မလုံလောက်ပါ။');
     setQty(it.product_id,it.unit_id,from_warehouse_id,before-it.quantity);
     setQty(it.product_id,it.unit_id,to_warehouse_id,dest+it.quantity);
     return {product_id:it.product_id,unit_id:it.unit_id,product_name:product(it.product_id)?.name,unit_name:unit(it.unit_id)?.name,quantity:it.quantity,source_before_quantity:before,source_after_quantity:before-it.quantity,destination_before_quantity:dest,destination_after_quantity:dest+it.quantity,before_quantity:before,after_quantity:before-it.quantity};
    });
    return record('TRANSFER',from_warehouse_id,rows,{from_warehouse_name:wh(from_warehouse_id),to_warehouse_name:wh(to_warehouse_id),to_warehouse_id});
   });
  },
  async correctStock({operation_id,warehouse_id,items,reason}){
   return once(operation_id,()=>{
    const rows=items.map(it=>{
     const before=qty(it.product_id,it.unit_id,warehouse_id),after=Number(it.quantity);
     if(after<0)throw Error('အနုတ်လက်ကျန် မဖြစ်ရပါ။');
     setQty(it.product_id,it.unit_id,warehouse_id,after);
     return {product_id:it.product_id,unit_id:it.unit_id,product_name:product(it.product_id)?.name,unit_name:unit(it.unit_id)?.name,quantity:Math.abs(after-before),before_quantity:before,after_quantity:after,correction_reason:reason};
    });
    return record('CORRECTION',warehouse_id,rows);
   });
  },
  async history({product_id=null,warehouse_id=null,operation_type=null,limit=500,offset=0}={}){
   let rows=data.records.slice();
   if(product_id)rows=rows.filter(x=>x.product_id===product_id);
   if(warehouse_id)rows=rows.filter(x=>x.warehouse_id===warehouse_id||x.to_warehouse_id===warehouse_id);
   if(operation_type)rows=rows.filter(x=>x.operation_type===operation_type);
   return clone(rows.slice(offset,offset+limit));
  },
  async editTransactionLine({record_id,product_id,unit_id,quantity}){
   const snapshot=clone(data);
   try{
    const rows=data.records.filter(x=>x.record_id===record_id&&x.product_id===product_id&&x.unit_id===unit_id);
    if(rows.length!==1)throw Error('ပြင်မည့် မှတ်တမ်းလိုင်းကို မတွေ့ပါ။');
    const row=rows[0],type=row.operation_type,oldRow=clone(row);
    const value=Number(quantity);
    if(!Number.isFinite(value)||(type==='CORRECTION'?value<0:value<=0))throw Error('အရေအတွက် မှန်ကန်စွာ ထည့်ပါ။');
    if(type==='CORRECTION')row.after_quantity=value;
    else row.quantity=value;
    const grouped=new Map();
    for(const item of data.records){
     if(!grouped.has(item.record_id))grouped.set(item.record_id,[]);
     grouped.get(item.record_id).push(item);
    }
    // Records are stored newest-first; reverse first so equal timestamps replay oldest-first too.
    const ordered=[...grouped.values()].reverse().sort((a,b)=>new Date(a[0].recorded_at)-new Date(b[0].recorded_at));
    const balances=new Map();
    const key=(pid,uid,wid)=>pid+'|'+uid+'|'+wid;
    const get=(pid,uid,wid)=>Number(balances.get(key(pid,uid,wid))||0);
    const set=(pid,uid,wid,n)=>balances.set(key(pid,uid,wid),Number(n));
    for(const batch of ordered){
     for(const item of batch){
      const q=Number(item.quantity||0);
      if(item.operation_type==='STOCK_IN'||item.operation_type==='OPENING_STOCK'){
       const before=get(item.product_id,item.unit_id,item.warehouse_id),after=before+q;
       item.before_quantity=before;item.after_quantity=after;set(item.product_id,item.unit_id,item.warehouse_id,after);
      }else if(item.operation_type==='STOCK_OUT'){
       const before=get(item.product_id,item.unit_id,item.warehouse_id),after=before-q;
       if(after<0)throw Error('နောက်ပိုင်း ပစ္စည်းအထွက်စာရင်းကြောင့် ဒီပြင်ဆင်မှုကို လက်ခံပါက လက်ကျန်အနုတ်ဖြစ်သွားပါမည်။');
       item.before_quantity=before;item.after_quantity=after;set(item.product_id,item.unit_id,item.warehouse_id,after);
      }else if(item.operation_type==='TRANSFER'){
       const from=item.warehouse_id,to=item.to_warehouse_id;
       const sourceBefore=get(item.product_id,item.unit_id,from),destBefore=get(item.product_id,item.unit_id,to);
       const sourceAfter=sourceBefore-q,destAfter=destBefore+q;
       if(sourceAfter<0)throw Error('နောက်ပိုင်းစာရင်းများကြောင့် မူလဂိုဒေါင်လက်ကျန် အနုတ်ဖြစ်သွားပါမည်။');
       item.source_before_quantity=sourceBefore;item.source_after_quantity=sourceAfter;
       item.destination_before_quantity=destBefore;item.destination_after_quantity=destAfter;
       item.before_quantity=sourceBefore;item.after_quantity=sourceAfter;
       set(item.product_id,item.unit_id,from,sourceAfter);set(item.product_id,item.unit_id,to,destAfter);
      }else if(item.operation_type==='CORRECTION'){
       const before=get(item.product_id,item.unit_id,item.warehouse_id),after=Number(item.after_quantity);
       if(!Number.isFinite(after)||after<0)throw Error('Adjustment လက်ကျန် မမှန်ကန်ပါ။');
       item.before_quantity=before;item.quantity=Math.abs(after-before);
       set(item.product_id,item.unit_id,item.warehouse_id,after);
      }
     }
    }
    const audit=data.audit||[];data.audit=audit;
    audit.unshift({id:id(),record_id,operation_type:type,product_id,unit_id,changed_at:now(),before:oldRow,after:clone(row)});
    data.balances=[...balances.entries()].map(([k,quantity])=>{
     const [product_id,unit_id,warehouse_id]=k.split('|');
     return {product_id,unit_id,warehouse_id,quantity};
    });
    const rec=data.records.find(x=>x.record_id===record_id);
    if(rec){rec.edited_at=now();rec.edit_count=(rec.edit_count||0)+1;}
    save();return {success:true};
   }catch(error){data=snapshot;throw error;}
  },
  async lowStock(){
   return clone(data.thresholds.map(t=>{
    const p=product(t.productId),u=unit(t.unitId),n=qty(t.productId,t.unitId,t.warehouseId);
    return {product_name:p?.name,unit_name:u?.name,warehouse_name:wh(t.warehouseId),current_quantity:n,alert_threshold:t.qty};
   }).filter(x=>x.current_quantity<=x.alert_threshold));
  },
  async saveThreshold({product_id,warehouse_id,unit_id,threshold}){
   let t=data.thresholds.find(x=>x.productId===product_id&&x.warehouseId===warehouse_id&&x.unitId===unit_id);
   if(t)t.qty=Number(threshold);else data.thresholds.push({productId:product_id,warehouseId:warehouse_id,unitId:unit_id,qty:Number(threshold)});
   save();return {success:true};
  },
  async operationStatus(operationId){return {success:data.operations.some(x=>x.id===operationId)};}
 };
 g.AMT_API=Object.freeze(api);
})(window);
