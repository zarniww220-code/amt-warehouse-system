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
  const ps=activeProducts().filter(p=>p.categoryId===currentCat&&productInWarehouse(p,currentWh)&&p.name.toLowerCase().includes(q));
  $('categoryProducts').innerHTML='<div class="btnrow"><button class="secondary small" id="backCats">‹ Category များ</button></div><h3>'+esc(catName(currentCat))+'</h3>'+
    (ps.map(p=>'<div class="listItem"><div class="main"><strong>'+esc(p.name)+'</strong><div class="sub" style="color:var(--yellow);font-weight:700">'+priceText(p)+'</div></div><button class="secondary small" data-detail="'+p.id+'">အသေးစိတ်</button></div>').join('')||'<div class="empty">ပစ္စည်းမရှိပါ။</div>');
  $('backCats').onclick=()=>{$('categoryProducts').classList.add('hidden');$('warehouseCategories').classList.remove('hidden');};
  document.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>showProductDetail(b.dataset.detail));
}
function priceText(p){
  const rows=(p.units||[]).filter(u=>!u.archived&&u.price!==null&&u.price!==undefined);
  return rows.length?rows.map(u=>u.name+': '+Number(u.price).toLocaleString('en-US')+' ကျပ်').join(' · '):'ဈေးနှုန်း မသတ်မှတ်ရသေး';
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
  const p=product(id);if(!p)return;
  $('warehouseProductDetail').classList.remove('hidden');$('categoryProducts').classList.add('hidden');
  $('warehouseProductDetail').innerHTML=
    '<div class="btnrow"><button class="secondary small" id="backProducts">‹ Product များ</button></div>'+
    '<h3>'+esc(p.name)+'</h3>'+
    '<div class="sectionTitle" style="margin-top:18px">Unit အလိုက် ရောင်းဈေးနှင့် လက်ကျန်</div>'+
    activeUnits(p.id).map(u=>{
      const history=(db.priceHistory||[]).filter(x=>x.product_id===p.id&&x.unit_id===u.id);
      const price=u.price===null||u.price===undefined?'မသတ်မှတ်ရသေး':Number(u.price).toLocaleString('en-US')+' ကျပ်';
      return '<div class="listItem"><div class="main"><strong>'+esc(u.name)+'</strong><div class="sub">ရောင်းဈေး · '+price+' · လက်ကျန် '+balance(p.id,u.id,currentWh)+'</div></div><button class="secondary small" data-edit-unit-price="'+u.id+'">ဈေးပြင်ရန်</button></div><div class="sub">'+history.slice(0,5).map(h=>(h.old_price===null?'စတင်သတ်မှတ်':Number(h.old_price).toLocaleString('en-US')+' ကျပ်')+' → '+Number(h.new_price).toLocaleString('en-US')+' ကျပ် · '+yangonDate(h.changed_at,true)).join('<br>')+'</div>';
    }).join('')+
    '<div class="sectionTitle" style="margin-top:18px">မှတ်ချက် / ဖော်ပြချက်</div>'+
    '<textarea id="productNotes" rows="4" placeholder="ကိုယ်ကြိုက်တဲ့ မှတ်ချက်ကို ရေးနိုင်ပါတယ်">'+esc(p.notes||'')+'</textarea>'+
    '<div class="btnrow"><button id="saveProductNotes">မှတ်ချက် သိမ်းမည်</button></div>';
  $('backProducts').onclick=()=>{$('warehouseProductDetail').classList.add('hidden');$('categoryProducts').classList.remove('hidden');};
  $('warehouseProductDetail').querySelectorAll('[data-edit-unit-price]').forEach(b=>b.onclick=async()=>{
    const uid=b.dataset.editUnitPrice,u=unit(uid);if(!u)return;
    const raw=prompt('ရောင်းဈေးအသစ် (ကျပ်) ထည့်ပါ',u.price===null||u.price===undefined?'':String(u.price));
    if(raw===null)return;
    if(raw.trim()===''||!Number.isFinite(Number(raw))||Number(raw)<0)return toast('ရောင်းဈေး မှန်ကန်စွာ ထည့်ပါ');
    try{await AMT_API.saveUnitPrice(p.id,uid,Number(raw));await refreshData();showProductDetail(p.id);toast('ရောင်းဈေး သိမ်းပြီးပါပြီ');}catch(e){fail(e);}
  });
  $('saveProductNotes').onclick=async()=>{
    try{await AMT_API.saveProductDetails(p.id,p.sellingPrice,$('productNotes').value);await refreshData();showProductDetail(p.id);toast('မှတ်ချက် သိမ်းပြီးပါပြီ');}catch(e){fail(e);}
  };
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
  const ps=activeProducts().filter(p=>p.name.toLowerCase().includes(q)); box.classList.remove('hidden');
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
  renderCategories();
}
function renderCategories(){
  const rows=db.categories.slice().sort((a,b)=>a.name.localeCompare(b.name));
  $('categoryManageList').innerHTML=rows.length?rows.map(c=>{
    const activeCount=db.products.filter(p=>!p.archived&&p.categoryId===c.id).length;
    const blocked=!c.archived&&activeCount>0;
    return '<div class="listItem"><div class="main"><strong>'+esc(c.name)+(c.archived?' (Archived)':'')+'</strong><div class="sub">'+(blocked?'အသုံးပြုနေသော Product '+activeCount+' ခု ရှိနေသဖြင့် Product များကို အရင် Archive လုပ်ပါ။':(c.archived?'ပြန်အသုံးပြုနိုင်သည်':'အသုံးပြုနေသည်'))+'</div></div><button class="secondary small" data-archivecat="'+c.id+'" '+(blocked?'disabled':'')+'>'+(c.archived?'Restore':'Archive')+'</button></div>';
  }).join(''):'<div class="empty">Category မရှိသေးပါ။</div>';
  document.querySelectorAll('[data-archivecat]').forEach(b=>b.onclick=async()=>{
    const c=db.categories.find(x=>x.id===b.dataset.archivecat);if(!c)return;
    try{await AMT_API.archiveCategory(c.id,!c.archived);await refreshData();toast('Category အခြေအနေ ပြောင်းပြီးပါပြီ');}catch(e){fail(e);}
  });
}
$('productManageSearch').oninput=renderProducts;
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

function addLine(container,type){
  const el=document.createElement('div'); el.className='lineCard';
  el.innerHTML='<div class="field"><label>Product</label><select class="lineProduct">'+opt(activeProducts().map(p=>({id:p.id,name:p.name})) )+'</select></div><div class="grid2"><div class="field"><label>Unit</label><select class="lineUnit"><option value="">Product ရွေးပါ</option></select></div><div class="field"><label>Quantity</label><input class="lineQty" type="number" min="0.001" step="0.001" placeholder="0"></div></div>'+(type==='in'?'<div class="grid2"><div class="field"><label>ရောင်းဈေး (ကျပ်)</label><input class="linePrice" type="number" min="0" step="0.01" placeholder="ရောင်းဈေး"></div><div class="field"><label>Supplier (မဖြည့်လည်းရ)</label><input class="lineSupplier" placeholder="Supplier အမည်"></div></div>':'')+'<button class="danger small removeLine">ဖယ်ရှားမည်</button>';
  const price=el.querySelector('.linePrice'),supplier=el.querySelector('.lineSupplier');
  el.querySelector('.lineProduct').onchange=e=>{
    const us=activeUnits(e.target.value);el.querySelector('.lineUnit').innerHTML=opt(us.map(u=>({id:u.id,name:u.name})));
    if(us.length===1)el.querySelector('.lineUnit').value=us[0].id;
    if(price)price.value=unit(el.querySelector('.lineUnit').value)?.price??'';
    saveDraft(type);
  };
  el.querySelector('.lineUnit').onchange=()=>{if(price)price.value=unit(el.querySelector('.lineUnit').value)?.price??'';saveDraft(type);};
  el.querySelector('.lineQty').oninput=()=>saveDraft(type);
  if(price)price.oninput=()=>saveDraft(type);
  if(supplier)supplier.oninput=()=>saveDraft(type);
  el.querySelector('.removeLine').onclick=()=>{el.remove();saveDraft(type);};
  $(container).appendChild(el);
  if(type==='in'&&inMode==='opening'&&supplier)supplier.closest('.field').classList.add('hidden');
  return el;
}
function readDraftLines(container){
  return [...$(container).querySelectorAll('.lineCard')].map(el=>({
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
  const map=new Map();for(const line of lines){
    const key=line.productId+'|'+line.unitId;
    if(!map.has(key))map.set(key,{...line,supplierNames:line.supplierName?[line.supplierName]:[]});
    else{const old=map.get(key);old.qty+=line.qty;if(line.supplierName&&!old.supplierNames.includes(line.supplierName))old.supplierNames.push(line.supplierName);}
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
      syncInMode();
    }
    if(type==='out')$('outWarehouse').value=d.warehouse||$('outWarehouse').value;
    if(type==='transfer'){$('fromWh').value=d.from||$('fromWh').value;$('toWh').value=d.to||$('toWh').value;}
    for(const l of d.lines||[]){
      const el=addLine(container,type);el.querySelector('.lineProduct').value=l.productId;
      el.querySelector('.lineProduct').dispatchEvent(new Event('change'));
      el.querySelector('.lineUnit').value=l.unitId||'';el.querySelector('.lineQty').value=l.qty??'';
      if(el.querySelector('.linePrice'))el.querySelector('.linePrice').value=l.sellingPrice??unit(l.unitId)?.price??'';
      if(el.querySelector('.lineSupplier'))el.querySelector('.lineSupplier').value=l.supplierName||'';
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
function syncInMode(){
  $('supplierFields').classList.toggle('hidden',inMode==='opening');
  document.querySelectorAll('#inLines .lineSupplier').forEach(x=>x.closest('.field').classList.toggle('hidden',inMode==='opening'));
}
$('inMode').onclick=e=>{
  const b=e.target.closest('button[data-mode]');if(!b)return;inMode=b.dataset.mode;
  document.querySelectorAll('#inMode button').forEach(x=>x.classList.toggle('active',x===b));
  syncInMode();saveDraft('in');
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
    const touched=!!(x.productId||x.unitId||String(x.qty||'').trim()||String(x.sellingPrice||'').trim()||String(x.supplierName||'').trim());
    return touched&&(!x.productId||!x.unitId||!Number.isFinite(Number(x.qty))||Number(x.qty)<=0||(type==='in'&&(String(x.sellingPrice).trim()===''||!Number.isFinite(Number(x.sellingPrice))||Number(x.sellingPrice)<0)));
  });
  if(incomplete)return toast('Product, Unit, Quantity နှင့် ရောင်းဈေးကို ပြည့်စုံအောင်ဖြည့်ပါ သို့မဟုတ် မသုံးမည့်လိုင်းကို ဖယ်ရှားပါ။');
  const parsed=getLines(container);
  if(type==='in'){
    const prices=new Map();
    for(const line of parsed){const key=line.productId+'|'+line.unitId;if(prices.has(key)&&prices.get(key)!==line.sellingPrice)return toast('Product/Unit တစ်ခုတည်းအတွက် ရောင်းဈေးမတူသော လိုင်းများရှိနေပါသည်။ ဈေးနှုန်းတူအောင် ပြင်ပါ။');prices.set(key,line.sellingPrice);}
  }
  const lines=mergeLines(parsed);if(!lines.length)return toast('ပစ္စည်း၊ Unit၊ Quantity ဖြည့်ပါ');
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
  const inDetails=type==='in'&&inMode==='supplier'?'<div class="notice">Stock In Date: '+esc(db.drafts.in?.date||$('inDate').value)+(db.drafts.in?.notes?' · Notes: '+esc(db.drafts.in.notes):'')+'</div>':'';
  $(target).innerHTML='<div class="card"><h3>Confirm မလုပ်မီ စစ်ဆေးရန်</h3><div class="sub">'+title+' · '+place+'</div>'+inDetails+

    lines.map(l=>'<div class="listItem"><div class="main"><strong>'+esc(product(l.productId).name)+'</strong><div class="sub">'+esc(unit(l.unitId).name)+(type==='in'?' · ရောင်းဈေး '+Number(l.sellingPrice).toLocaleString('en-US')+' ကျပ်'+(l.supplierName?' · Supplier '+esc(l.supplierName):''):'')+'</div></div><b>'+l.qty+'</b></div>').join('')+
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
  if(activeProducts().some(p=>p.name.toLowerCase()===n.trim().toLowerCase()))return toast('Product ရှိပြီးသားပါ။ ရှိပြီးသား Product ကို ရွေးပါ။');
  const cats=activeCats();if(!cats.length)return toast('အရင် Category အသစ်ထည့်ပါ။');
  const c=prompt('Category အမည် (ရှိပြီးသား)',cats[0].name);if(c===null)return;
  const cat=cats.find(x=>x.name.toLowerCase()===c.trim().toLowerCase());if(!cat)return toast('Category မတွေ့ပါ');
  const u=prompt('Unit အမည်');if(!u||!u.trim())return;
  const rawPrice=prompt('ဒီ Product/Unit ရဲ့ ရောင်းဈေး (ကျပ်)');if(rawPrice===null)return;
  if(rawPrice.trim()===''||!Number.isFinite(Number(rawPrice))||Number(rawPrice)<0)return toast('ရောင်းဈေး မှန်ကန်စွာ ထည့်ပါ။');
  try{
    const p=await AMT_API.addProduct(n.trim(),cat.id);
    await AMT_API.addUnit(p.product_id,u.trim());await refreshData();
    const line=addLine('inLines','in');line.querySelector('.lineProduct').value=p.product_id;
    line.querySelector('.lineProduct').dispatchEvent(new Event('change'));
    line.querySelector('.linePrice').value=Number(rawPrice);saveDraft('in');
    toast('Product နှင့် Unit ထည့်ပြီးပါပြီ။ Quantity ဖြည့်ပြီး စာရင်းစစ်ဆေးပါ။');
  }catch(e){fail(e);await refreshData();}
};

function renderBalance(){
  const wid=$('balanceWh').value,q=$('balanceSearch').value.trim().toLowerCase();
  const rows=activeProducts().flatMap(p=>activeUnits(p.id).map(u=>({p,u,n:balance(p.id,u.id,wid)})))
    .filter(x=>(x.n!==0||!!q)&&(x.p.name.toLowerCase().includes(q)));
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
  const before=balance(pid,unitId,wid),target=$('adjustDirection').value==='increase'?before+qty:before-qty;
  if(target<0)return toast('လက်ကျန်ထက် ပိုလျော့၍မရပါ');
  const payloadKey=[pid,unitId,wid,target,reason].join('|');let pending;
  try{pending=JSON.parse(localStorage.getItem('amt_adjust_pending_v1')||'null');}catch{}
  if(pending&&pending.payloadKey!==payloadKey)return toast('ယခင် Adjustment အခြေအနေ မသေချာသေးပါ။ မူလအချက်အလက်အတိုင်း အရင် Retry လုပ်ပါ။');
  if(!pending)pending={payloadKey,operationId:AMT_API.operationId()};
  localStorage.setItem('amt_adjust_pending_v1',JSON.stringify(pending));
  const button=$('confirmAdjustment');button.disabled=true;
  try{
    let result;
    try{result=await AMT_API.correctStock({operation_id:pending.operationId,warehouse_id:wid,items:[{product_id:pid,unit_id:unitId,quantity:target}],reason});}
    catch(rpcError){throw rpcError;}
    if(!result?.success)throw new Error('Server အတည်ပြုချက် မရရှိပါ။');
    localStorage.removeItem('amt_adjust_pending_v1');$('adjustQty').value='';$('adjustReason').value='';
    const refreshed=await refreshAfterCommit();
    renderBalance();
    toast(refreshed?'Adjustment သိမ်းပြီးပါပြီ။':'Adjustment ကို Server မှ သိမ်းပြီးပါပြီ။ Data ပြန်ရယူရန် Internet စစ်ဆေးပါ။');
  }catch(e){fail(e);}finally{button.disabled=false;}
};

$('historyTabs').onclick=e=>{
  const b=e.target.closest('button[data-filter]');if(!b)return;histFilter=b.dataset.filter;
  document.querySelectorAll('#historyTabs button').forEach(x=>x.classList.toggle('active',x===b));renderHistory();
};
['historyFrom','historyTo','historyWh','historySearch'].forEach(id=>$(id).oninput=()=>renderHistory());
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
    const q=$('historySearch').value.trim().toLowerCase(),from=$('historyFrom').value,to=$('historyTo').value;
    const filtered=historyRows.filter(r=>{
      const day=r.operation_type==='STOCK_IN'&&r.transaction_date
        ?String(r.transaction_date).slice(0,10)
        :yangonDateKey(r.recorded_at);
      const kind=histFilter!=='in'||r.operation_type==='STOCK_IN'||r.operation_type==='OPENING_STOCK';
      return kind&&(!from||day>=from)&&(!to||day<=to)&&(!q||String(r.product_name||'').toLowerCase().includes(q));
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
$('historyMore').onclick=()=>renderHistory(true);

function showHistoryDetail(id,groups){
  const items=groups.get(id)||[];if(!items.length)return;const r=items[0];
  const details=items.map(x=>'<div class="listItem"><div class="main"><strong>'+esc(x.product_name)+'</strong><div class="sub">'+esc(x.unit_name)+' · '+
    (x.operation_type==='TRANSFER'?'From '+x.source_before_quantity+' → '+x.source_after_quantity+' / To '+x.destination_before_quantity+' → '+x.destination_after_quantity:'Before '+x.before_quantity+' → After '+x.after_quantity)+
    (x.correction_reason?' · '+esc(x.correction_reason):'')+(x.operation_type==='STOCK_IN'?(x.selling_price!==null&&x.selling_price!==undefined?' · ရောင်းဈေး '+Number(x.selling_price).toLocaleString('en-US')+' ကျပ်':'')+(x.supplier_name?' · Supplier '+esc(x.supplier_name):''):'')+'</div></div><div class="actions"><b>'+x.quantity+'</b><button class="secondary small" data-edit-history-line="'+esc(x.product_id)+'|'+esc(x.unit_id)+'">ပြင်ရန်</button></div></div>').join('');
  const meta=r.operation_type==='STOCK_IN'?'<div class="notice">Stock In Date: '+esc(r.transaction_date||'—')+' · Supplier: '+esc(r.supplier_name||'—')+(r.notes?'<br>Notes: '+esc(r.notes):'')+'</div>':'';
  const d=document.createElement('div');d.innerHTML='<div class="card"><h3>Transaction Details</h3><div class="sub">'+yangonDate(r.recorded_at,true)+'</div>'+meta+details+'<button class="secondary" id="closeDetail">ပိတ်မည်</button></div>';
  $('historyList').prepend(d);
  d.querySelectorAll('[data-edit-history-line]').forEach(b=>b.onclick=async()=>{
    const [pid,uid]=b.dataset.editHistoryLine.split('|');
    const row=items.find(x=>x.product_id===pid&&x.unit_id===uid);if(!row)return;
    const isAdjustment=row.operation_type==='CORRECTION';
    const current=isAdjustment?row.after_quantity:row.quantity;
    const raw=prompt(isAdjustment?'ပြင်ပြီးနောက် လက်ကျန်အသစ် ထည့်ပါ':'အရေအတွက်အသစ် ထည့်ပါ',String(current));
    if(raw===null)return;
    const value=Number(raw.trim());
    if(!Number.isFinite(value)||(isAdjustment?value<0:value<=0))return toast('အရေအတွက် မှန်ကန်စွာ ထည့်ပါ');
    if(value===current)return;
    b.disabled=true;
    try{
      const result=await AMT_API.editTransactionLine({record_id:id,product_id:pid,unit_id:uid,quantity:value});
      if(!result?.success)throw new Error('ပြင်ဆင်မှု အတည်မပြုနိုင်ပါ။');
      await refreshData();await renderHistory();toast('မှတ်တမ်းပြင်ဆင်ပြီး လက်ကျန်များ ပြန်တွက်ပြီးပါပြီ။');
    }catch(e){fail(e);b.disabled=false;}
  });
  $('closeDetail').onclick=()=>d.remove();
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
