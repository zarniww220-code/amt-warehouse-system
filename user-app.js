/* AMT Warehouse User PWA — read-only interface */
'use strict';
const SUPABASE_URL='https://abzjkwzbxstlvcxkvxep.supabase.co';
const SUPABASE_KEY='sb_publishable_pUaMchvFlefj17f8AhtlVQ_wvOxhSWY';
const CACHE_KEY='amt_user_pwa_snapshot_v1';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data={warehouses:[],categories:[],products:[],units:[],balances:[]};
let selectedWarehouse=null,selectedCategory=null,selectedProduct=null;

// Keep Android/WebView browser history aligned with the in-app screen stack.
// Capacitor's default Android Back handling returns through WebView history
// before exiting the app, so no native plugin or permission change is needed.
function pushNavigationState(){
 const state={amtWarehouseView:true,warehouse:selectedWarehouse,category:selectedCategory,product:selectedProduct};
 const current=history.state;
 if(current?.amtWarehouseView&&current.warehouse===state.warehouse&&current.category===state.category&&current.product===state.product)return;
 history.pushState(state,'','#'+(state.product?'product':state.category?'category':state.warehouse?'warehouse':'home'));
}
function restoreNavigationState(state){
 if(!state?.amtWarehouseView){
  selectedWarehouse=null;selectedCategory=null;selectedProduct=null;
 }else{
  selectedWarehouse=state.warehouse||null;
  selectedCategory=state.category||null;
  selectedProduct=state.product||null;
 }
 renderCurrentView();
}
const client=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
function balance(pid,uid,wid){const row=data.balances.find(x=>x.product_id===pid&&x.unit_id===uid&&x.warehouse_id===wid);return row?Number(row.quantity||0):null;}
function productInWarehouse(p,wid){return data.balances.some(x=>x.product_id===p.id&&x.warehouse_id===wid);}
function activeUnits(pid){return data.units.filter(u=>u.product_id===pid&&!u.is_archived);}
function unitPrice(u,p){const value=u.selling_price===null||u.selling_price===undefined?p.selling_price:u.selling_price;return value===null||value===undefined?'ဈေးနှုန်း မသတ်မှတ်ရသေး':'ရောင်းဈေး '+Number(value).toLocaleString('en-US')+' ကျပ်';}
function unitPriceLines(pid,wid){const p=data.products.find(x=>x.id===pid);const rows=activeUnits(pid).filter(u=>wid?balance(pid,u.id,wid)!==null:true);return rows.map(u=>'<div class="unitPrice"><span>'+esc(u.unit_name)+'</span><strong>'+esc(unitPrice(u,p))+'</strong></div>').join('')||'<div class="sub">Unit / ဈေးနှုန်း မရှိပါ။</div>';}
function dateTime(v){if(!v)return '—';return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Yangon',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date(v));}
function visibleProducts(wid){return data.products.filter(p=>!p.is_archived&&productInWarehouse(p,wid));}
function setStatus(online,message){$('connectionText').textContent=message;$('connectionText').style.color=online?'#aaa':'#efb1b1';}
function saveSnapshot(){try{localStorage.setItem(CACHE_KEY,JSON.stringify({data,savedAt:new Date().toISOString()}));}catch(e){console.warn('Snapshot cache unavailable',e);}}
function loadSnapshot(){try{const s=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');if(s?.data){data=s.data;$('updatedText').textContent='သိမ်းထားသောစာရင်း';return true;}}catch{}return false;}
async function loadData(){
 if(!client)throw new Error('Supabase Library မရရှိသေးပါ။ Internet ချိတ်ဆက်ပြီး ပြန်ဖွင့်ပါ။');
 const [w,c,p,u,b]=await Promise.all([
  client.from('warehouses').select('id,name').order('name'),
  client.from('categories').select('id,name,sort_order,is_archived').order('sort_order').order('name'),
  client.from('products').select('id,name,category_id,is_archived,created_at,selling_price,price_updated_at,notes').order('name'),
  client.from('product_units').select('id,product_id,unit_name,is_archived,selling_price').order('unit_name'),
  client.from('stock_balances').select('product_id,warehouse_id,unit_id,quantity')
 ]);
 for(const [r,label] of [[w,'Warehouse'],[c,'Category'],[p,'Product'],[u,'Unit'],[b,'Stock']])if(r.error)throw new Error(label+' ဖတ်မရပါ: '+r.error.message);
 data={warehouses:w.data,categories:c.data,products:p.data,units:u.data,balances:b.data};
 saveSnapshot();$('updatedText').textContent='Updated '+dateTime(new Date().toISOString());setStatus(true,'Online · နောက်ဆုံးစာရင်းကို ရယူပြီးပါပြီ');renderHome();
}
function warehouseProductCount(wid){
 return new Set(data.balances.filter(row=>row.warehouse_id===wid).map(row=>row.product_id)).size;
}
function renderHome(){
 $('warehouseList').innerHTML=data.warehouses.map(w=>{
  const count=warehouseProductCount(w.id);
  const summary='<span class="warehouseTotals"><span class="warehouseTotal"><b>'+Number(count).toLocaleString('en-US')+'</b><small>ပစ္စည်းအမျိုးအစား</small></span></span>';
  return '<button class="warehouse" data-open-wh="'+esc(w.id)+'"><span class="name">'+esc(w.name)+'</span>'+summary+'</button>';
 }).join('')||'<div class="empty">Warehouse မရှိပါ။</div>';
 renderDashboardCategories();
}
function renderDashboardCategories(){
 const rows=[];
 for(const w of data.warehouses){
  const products=visibleProducts(w.id);
  const cats=data.categories.filter(c=>!c.is_archived&&products.some(p=>p.category_id===c.id));
  for(const c of cats){
   const count=products.filter(p=>p.category_id===c.id).length;
   rows.push('<div class="item"><div class="itemMain"><strong>'+esc(w.name)+' — '+esc(c.name)+'</strong><div class="sub">'+count+' Products</div></div><button class="secondary small" data-open-dashboard-cat="'+esc(c.id)+'" data-open-dashboard-wh="'+esc(w.id)+'">ကြည့်ရန် ›</button></div>');
  }
 }
 $('dashboardCategoryList').innerHTML=rows.join('')||'<div class="empty">Product ရှိသော Category မရှိသေးပါ။</div>';
}
function showWarehouse(id){
 selectedWarehouse=id;selectedCategory=null;selectedProduct=null;pushNavigationState();
 const w=data.warehouses.find(x=>x.id===id);$('warehouseTitle').textContent=w?.name||'WAREHOUSE';
 $('home').classList.add('hidden');$('warehousePage').classList.remove('hidden');
 $('warehouseSearch').value='';$('categoryList').classList.remove('hidden');$('productList').classList.add('hidden');$('productDetail').classList.add('hidden');renderCategories();
}
function renderCategories(){
 const cats=data.categories.filter(c=>!c.is_archived&&visibleProducts(selectedWarehouse).some(p=>p.category_id===c.id));
 $('categoryList').innerHTML=cats.map(c=>{const n=visibleProducts(selectedWarehouse).filter(p=>p.category_id===c.id).length;return '<div class="item"><div class="itemMain"><strong>'+esc(c.name)+'</strong><div class="sub">'+n+' Products</div></div><button class="secondary small" data-open-cat="'+esc(c.id)+'">ကြည့်ရန် ›</button></div>';}).join('')||'<div class="empty">ဒီဂိုဒေါင်တွင် Category မရှိသေးပါ။</div>';
}
function showCategory(id){
 selectedCategory=id;selectedProduct=null;pushNavigationState();$('categoryList').classList.add('hidden');$('productDetail').classList.add('hidden');$('productList').classList.remove('hidden');renderProducts();
}
function renderProducts(){
 const q=$('warehouseSearch').value.trim().toLowerCase();
 const rows=visibleProducts(selectedWarehouse).filter(p=>p.category_id===selectedCategory&&p.name.toLowerCase().includes(q));
 $('productList').innerHTML='<div class="item"><button class="back small" id="backCategories">‹ Category များ</button><strong>'+esc(data.categories.find(c=>c.id===selectedCategory)?.name||'')+'</strong></div>'+
 (rows.length?rows.map(p=>'<div class="item"><div class="itemMain"><strong>'+esc(p.name)+'</strong>'+unitPriceLines(p.id,selectedWarehouse)+'</div><button class="secondary small" data-open-product="'+esc(p.id)+'">အသေးစိတ်</button></div>').join(''):'<div class="empty">Product မရှိပါ။</div>');
}
function showProduct(id){
 selectedProduct=id;const p=data.products.find(x=>x.id===id);if(!p)return;pushNavigationState();
 const units=activeUnits(id).filter(u=>balance(id,u.id,selectedWarehouse)!==null);
 $('productList').classList.add('hidden');$('productDetail').classList.remove('hidden');
 $('productDetail').innerHTML='<div class="item"><button class="back small" id="backProducts">‹ Product များ</button></div>'+
 '<div class="detailName">'+esc(p.name)+'</div>'+
 '<div class="sectionTitle">Unit အလိုက် ရောင်းဈေးနှင့် လက်ကျန်</div><div class="qtyGrid">'+(units.map(u=>'<div class="qty"><span>'+esc(u.unit_name)+'</span><b>'+Number(balance(id,u.id,selectedWarehouse)).toLocaleString('en-US')+'</b><small>'+esc(unitPrice(u,p))+'</small></div>').join('')||'<div class="empty">Unit / လက်ကျန်စာရင်းမရှိပါ။</div>')+'</div>'+
 '<div class="sectionTitle">Date / Time</div><div class="sub">'+dateTime(p.price_updated_at||p.created_at)+'</div>'+
 '<div class="sectionTitle">မှတ်ချက် / ဖော်ပြချက်</div><div class="note">'+(p.notes?esc(p.notes):'မှတ်ချက်မရှိပါ။')+'</div>';
}
function renderCurrentView(){
 $('home').classList.toggle('hidden',!!selectedWarehouse);
 $('warehousePage').classList.toggle('hidden',!selectedWarehouse);
 if(selectedWarehouse&&!data.warehouses.some(w=>w.id===selectedWarehouse)){
  selectedWarehouse=null;selectedCategory=null;selectedProduct=null;
  $('warehousePage').classList.add('hidden');$('home').classList.remove('hidden');
 }
 if(selectedWarehouse){
  const productsHere=visibleProducts(selectedWarehouse);
  if(selectedProduct&&!productsHere.some(p=>p.id===selectedProduct)){
   selectedProduct=null;$('productDetail').classList.add('hidden');
  }
  if(selectedCategory&&!data.categories.some(c=>c.id===selectedCategory&&!c.is_archived&&productsHere.some(p=>p.category_id===c.id))){
   selectedCategory=null;$('productList').classList.add('hidden');
  }
  if(selectedProduct)showProduct(selectedProduct);
  else if(selectedCategory){
   $('categoryList').classList.add('hidden');$('productList').classList.remove('hidden');$('productDetail').classList.add('hidden');renderProducts();
  }else{
   $('categoryList').classList.remove('hidden');$('productList').classList.add('hidden');$('productDetail').classList.add('hidden');renderCategories();
  }
 }
 const q=$('globalSearch').value.trim().toLowerCase();searchAll(q);
}
async function refreshNow(){
 const btn=$('refreshButton');if(btn)btn.disabled=true;
 if(btn)btn.textContent='ရယူနေသည်…';
 try{await loadData();renderCurrentView();}
 catch(e){console.error(e);setStatus(false,'Refresh မအောင်မြင်ပါ · '+e.message);}
 finally{if(btn){btn.disabled=false;btn.textContent='ပြန်ရယူရန် ↻';}}
}
function searchAll(q){
 const box=$('searchResults');if(!q){box.classList.add('hidden');box.innerHTML='';return;}
 const rows=data.products.filter(p=>!p.is_archived&&p.name.toLowerCase().includes(q));
 box.classList.remove('hidden');
 box.innerHTML='<div class="sub">ရှာဖွေမှုရလဒ် · '+rows.length+'</div>'+
 (rows.map(p=>'<div class="result"><strong>'+esc(p.name)+'</strong><div class="sub">'+esc(data.categories.find(c=>c.id===p.category_id)?.name||'')+'</div>'+unitPriceLines(p.id,null)+
 data.warehouses.map(w=>{const us=activeUnits(p.id).filter(u=>balance(p.id,u.id,w.id)!==null);return us.length?'<div class="resultWh">'+esc(w.name)+' · '+us.map(u=>esc(u.unit_name)+' '+Number(balance(p.id,u.id,w.id)).toLocaleString('en-US')).join(' / ')+'</div>':'';}).join('')+'</div>').join('')||'<div class="empty">မတွေ့ပါ။</div>');
}
$('refreshButton').addEventListener('click',refreshNow);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshNow();});
document.addEventListener('click',e=>{
 const dashboardCat=e.target.closest('[data-open-dashboard-cat]');
 if(dashboardCat){showWarehouse(dashboardCat.dataset.openDashboardWh);showCategory(dashboardCat.dataset.openDashboardCat);return;}
 const wh=e.target.closest('[data-open-wh]');if(wh)return showWarehouse(wh.dataset.openWh);
 const cat=e.target.closest('[data-open-cat]');if(cat)return showCategory(cat.dataset.openCat);
 const prod=e.target.closest('[data-open-product]');if(prod)return showProduct(prod.dataset.openProduct);
 if(e.target.id==='backHome'||e.target.id==='backCategories'||e.target.id==='backProducts'){if(history.state?.amtWarehouseView)history.back();else restoreNavigationState({amtWarehouseView:true,warehouse:e.target.id==='backHome'?null:selectedWarehouse,category:e.target.id==='backProducts'?selectedCategory:null,product:null});}
});
window.addEventListener('popstate',event=>restoreNavigationState(event.state));
history.replaceState({amtWarehouseView:true,warehouse:null,category:null,product:null},'','#home');
 
// Handle the physical Android Back button using the same in-app navigation stack.
const NativeApp=window.Capacitor?.registerPlugin?.('App');
if(NativeApp){
 NativeApp.addListener('backButton',()=>{
  const state=history.state;
  if(state?.amtWarehouseVoucher||(state?.amtWarehouseView&&(state.product||state.category||state.warehouse))){
   history.back();
  }else{
   NativeApp.exitApp();
  }
 }).catch(error=>console.warn('Android Back handler could not be registered:',error));
}

$('warehouseSearch').addEventListener('input',()=>{if(!$('productList').classList.contains('hidden'))renderProducts();});
$('globalSearch').addEventListener('input',e=>searchAll(e.target.value.trim().toLowerCase()));
(async()=>{
 const cached=loadSnapshot();if(cached){renderHome();setStatus(false,'Offline / သိမ်းထားသော နောက်ဆုံးစာရင်း');}
 try{await loadData();}catch(e){console.error(e);if(!cached){$('warehouseList').innerHTML='<div class="notice">'+esc(e.message)+'</div>';setStatus(false,'Database ချိတ်ဆက်မရပါ');}else setStatus(false,'Offline · သိမ်းထားသောစာရင်းကို ပြသနေပါသည်');}
})();
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(e=>console.warn('PWA service worker:',e)));
