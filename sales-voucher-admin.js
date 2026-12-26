const SHOP={name:'အောင်မေတ္တာ',description:'စားသောက်ကုန်ထုပ်ပိုးပစ္စည်အမျိုးမျိုးနဲ့ အအေးဆိုင်သုံး ပစ္စည်များရောင်းဝယ်ရေး',address:'အမှတ် (107) ဗညားဒလလမ်း၊ 124လမ်းထိပ်၊ 4လမ်း ကားမှတ်တိုင်နှင့် မင်္ဂလာစျေးအနီး၊ ရန်ကုန်မြို့၊',phones:['0943039597','09798411145','09421163322']};
'use strict';
const SUPABASE_URL='https://abzjkwzbxstlvcxkvxep.supabase.co';
const SUPABASE_KEY='sb_publishable_pUaMchvFlefj17f8AhtlVQ_wvOxhSWY';
const db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:2});
let products=[],categories=[],selectedCategory='all',lines=[],activeGroup=null,activePage=null,pages=[],editableGroup=false,bulkMode=false;
function say(s){$('status').textContent=s||''}
function priceFor(p,units){const a=[...new Set(units.filter(x=>!x.is_archived&&x.selling_price!=null).map(x=>Number(x.selling_price)))];if(a.length===1)return a[0];if(a.length>1)return null;return p.selling_price==null?null:Number(p.selling_price)}
async function loadProducts(){const [p,c,u]=await Promise.all([db.from('products').select('id,name,category_id,is_archived,selling_price').eq('is_archived',false).order('name'),db.from('categories').select('id,name,sort_order,is_archived').eq('is_archived',false).order('sort_order').order('name'),db.from('product_units').select('product_id,is_archived,selling_price')]);for(const x of [p,c,u])if(x.error)throw x.error;const map=new Map();(u.data||[]).forEach(x=>{if(!map.has(x.product_id))map.set(x.product_id,[]);map.get(x.product_id).push(x)});products=(p.data||[]).map(x=>({...x,price:priceFor(x,map.get(x.id)||[])}));categories=c.data||[];renderCategories();renderProducts()}
function renderCategories(){const list=categories.filter(c=>products.some(p=>p.category_id===c.id));$('categoryList').innerHTML='<button class="'+(selectedCategory==='all'?'active':'')+'" data-cat="all">အားလုံး</button>'+list.map(c=>'<button class="'+(selectedCategory===c.id?'active':'')+'" data-cat="'+esc(c.id)+'">'+esc(c.name)+'</button>').join('')}
function renderProducts(){const q=$('productSearch').value.trim().toLowerCase();const rows=products.filter(p=>(selectedCategory==='all'||p.category_id===selectedCategory)&&(!q||p.name.toLowerCase().includes(q)));$('productList').innerHTML=rows.map(p=>'<button class="product" data-add="'+esc(p.id)+'" '+(p.price==null?'disabled':'')+'><b>'+esc(p.name)+'</b><small>'+(p.price==null?'ဈေးနှုန်းမရှိ':money(p.price))+'</small></button>').join('')||'<div class="empty">ပစ္စည်းမတွေ့ပါ။</div>'}
function renderVoucher(){$('voucherRows').innerHTML=lines.length?lines.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(x.name)+'</td><td class="num"><input class="qty" type="number" min="0.01" step="any" data-qty="'+esc(x.product_id)+'" value="'+esc(x.quantity)+'"></td><td class="num">'+money(x.rate)+'</td><td class="num">'+money(x.quantity*x.rate)+'</td><td><button class="remove" data-remove="'+esc(x.product_id)+'">ဖယ်</button></td></tr>').join(''):'<tr><td colspan="6" class="empty">ပစ္စည်းမထည့်ရသေးပါ။</td></tr>';$('grandTotal').textContent=money(lines.reduce((s,x)=>s+x.quantity*x.rate,0));$('lineCount').textContent=bulkMode?'စုစုပေါင်း ပစ္စည်း '+lines.length+' မျိုး · သိမ်းလျှင် တစ်စောင် 17 မျိုးစီ ခွဲပေးမည်':'ပစ္စည်း '+lines.length+' / 17 မျိုး';$('voucherNo').textContent=activePage?.voucher_code||'ဘောင်ချာအသစ်'}
function addProduct(id){if(!editableGroup)return alert('အသစ်ဖွင့်ထားသော သို့မဟုတ် ကူးထားသော Version ထဲတွင်သာ ပြင်ဆင်နိုင်ပါသည်။');const p=products.find(x=>x.id===id);if(!p||p.price==null)return;const old=lines.find(x=>x.product_id===id);if(old)old.quantity+=1;else{if(!bulkMode&&lines.length>=17){alert('တစ်စောင်တွင် ပစ္စည်း 17 မျိုးအထိသာ ထည့်နိုင်ပါသည်။');return}lines.push({product_id:p.id,name:p.name,quantity:1,rate:p.price})}renderVoucher()}
async function refreshGroups(){const {data,error}=await db.from('sales_voucher_groups').select('id,group_code,revision_of_group_id,created_at').order('created_at',{ascending:false}).limit(50);if(error)throw error;$('savedGroups').innerHTML=(data||[]).map(g=>'<div class="groupItem"><span><b>'+esc(g.group_code)+'</b><br><small class="muted">'+new Date(g.created_at).toLocaleString('en-GB')+'</small></span><div class="actions"><button class="secondary" data-group="'+esc(g.id)+'">ကြည့်ရန်</button><button data-copy-group="'+esc(g.id)+'">ကူး၍ ပြင်ရန်</button><button class="secondary" data-pdf-group="'+esc(g.id)+'">A4 PDF ထုတ်ရန်</button></div></div>').join('')||'<div class="empty">သိမ်းထားသောအမှာစာ မရှိသေးပါ။</div>'}
async function exportGroupPdf(id){
 const {data:g,error}=await db.from('sales_voucher_groups').select('id,group_code,created_at,buyer_name,buyer_phone,buyer_address').eq('id',id).single();if(error)throw error;
 const {data:ps,error:pe}=await db.from('sales_voucher_pages').select('id,page_number,voucher_code,items,total_amount,created_at').eq('group_id',id).order('page_number');if(pe)throw pe;
 const saved=(ps||[]).filter(p=>Array.isArray(p.items)&&p.items.length>0);
 if(!saved.length){alert('သိမ်းထားသော ဘောင်ချာမရှိသေးပါ။');return}
 if(typeof window.html2canvas!=='function'||!window.jspdf?.jsPDF){throw new Error('PDF ထုတ်ရန် လိုအပ်သော စနစ်ကို မရရှိသေးပါ။ အင်တာနက်ဖွင့်ပြီး ပြန်စမ်းပါ။')}
 const root=$('printRoot');
 const date=v=>v?new Date(v).toLocaleDateString('en-GB',{timeZone:'Asia/Yangon'}):'';
 const shopDescription='စားသောက်ကုန်ထုပ်ပိုးပစ္စည်အမျိုးမျိုးနဲ့<br>အအေးဆိုင်သုံး ပစ္စည်များရောင်းဝယ်ရေး';
 const shopAddress='အမှတ် (107)<br>ဗညားဒလလမ်း၊ 124လမ်းထိပ်၊ 4လမ်း ကားမှတ်တိုင်နှင့်<br>မင်္ဂလာစျေးအနီး၊ ရန်ကုန်မြို့၊';
 const style=`<style>
 #pdfStage{width:210mm;background:#fff;color:#111;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
 .pdfPage{width:210mm;height:297mm;padding:12mm;box-sizing:border-box;background:#fff;color:#111;overflow:hidden;position:relative}
 .p-header{text-align:left;border-bottom:2px solid #222;padding-bottom:5mm;margin-bottom:6mm}
 .p-shop{display:grid;grid-template-columns:36% 64%;gap:3mm;align-items:start}
 .p-shopname{font-size:25pt;font-weight:900;line-height:1.25;overflow-wrap:anywhere}
 .p-shopinfo{font-size:9.5pt;line-height:1.65;text-align:right;white-space:normal;overflow-wrap:anywhere;word-break:normal}
 .p-title{text-align:center;font-size:17pt;font-weight:800;margin:5mm 0}
 .p-meta{display:flex;justify-content:space-between;gap:5mm;font-size:10pt;font-weight:700}
 .p-buyer{display:grid;grid-template-columns:1fr 1fr;gap:4mm;font-size:10pt;line-height:1.8;margin-top:4mm}
 .p-buyer>div:last-child{text-align:right}
 .p-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10pt}
 .p-table th,.p-table td{border:1px solid #777;padding:2.4mm 2mm;color:#111;text-align:left;overflow-wrap:anywhere;vertical-align:middle}
 .p-table th{background:#eee;font-weight:800}
 .p-table th:first-child,.p-table td:first-child{width:9%;text-align:center}
 .p-table th:nth-child(2),.p-table td:nth-child(2){width:43%}
 .p-table th:nth-child(3),.p-table td:nth-child(3){width:13%}
 .p-table th:nth-child(4),.p-table td:nth-child(4){width:16%}
 .p-table th:nth-child(5),.p-table td:nth-child(5){width:19%}
 .p-num{text-align:right!important}
 .p-total{display:flex;justify-content:space-between;align-items:center;border-top:2px solid #222;margin-top:7mm;padding-top:5mm;font-size:13pt;font-weight:800}
 .p-total strong{font-size:16pt}
 .p-sign{text-align:right;margin-top:18mm;font-size:11pt}
 </style>`;
 const pagesHtml=saved.map(p=>{
  const rows=p.items.map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(x.name)+'</td><td class="p-num">'+money(x.quantity)+'</td><td class="p-num">'+money(x.rate)+'</td><td class="p-num">'+money(x.amount??Number(x.quantity)*Number(x.rate))+'</td></tr>').join('');
  const total=p.total_amount??p.items.reduce((s,x)=>s+Number(x.amount??Number(x.quantity)*Number(x.rate)),0);
  return '<section class="pdfPage"><header class="p-header"><div class="p-shop"><div class="p-shopname">'+esc(SHOP.name)+'</div><div class="p-shopinfo">'+shopDescription+'<br>'+shopAddress+'<br>'+SHOP.phones.map(esc).join(' · ')+'</div></div><div class="p-title">အရောင်းဘောင်ချာ</div><div class="p-meta"><span>အမှာစာ: '+esc(g.group_code)+'</span><span>ဘောင်ချာ: '+esc(p.voucher_code)+'</span></div><div class="p-buyer"><div>ဝယ်သူအမည်: '+esc(g.buyer_name||'')+'<br>လိပ်စာ: '+esc(g.buyer_address||'')+'</div><div>နေ့စွဲ: '+esc(date(g.created_at))+'<br>ဖုန်း: '+esc(g.buyer_phone||'')+'</div></div></header><table class="p-table"><thead><tr><th>စဉ်</th><th>အမျိုးအမည်</th><th class="p-num">ဦးရေ</th><th class="p-num">နှုန်း</th><th class="p-num">သင့်ငွေ</th></tr></thead><tbody>'+rows+'</tbody></table><div class="p-total"><span>စုစုပေါင်းကျငွေ</span><strong>'+money(total)+' ကျပ်</strong></div><div class="p-sign">လက်မှတ် ____________________</div></section>';
 }).join('');
 root.innerHTML=style+'<div id="pdfStage">'+pagesHtml+'</div>';
 root.style.cssText='display:block!important;position:fixed;left:0;top:0;width:210mm;background:#fff;z-index:99999';
 try{
  if(document.fonts?.ready)await document.fonts.ready;
  const {jsPDF}=window.jspdf;
  const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
  const elements=[...root.querySelectorAll('.pdfPage')];
  for(let i=0;i<elements.length;i++){
   const canvas=await window.html2canvas(elements[i],{scale:2,backgroundColor:'#ffffff',useCORS:true,logging:false,scrollX:0,scrollY:0,windowWidth:794,windowHeight:1123,width:794,height:1123});
   const image=canvas.toDataURL('image/jpeg',0.97);
   if(i>0)pdf.addPage('a4','portrait');
   pdf.addImage(image,'JPEG',0,0,210,297,undefined,'FAST');
  }
  pdf.save('AMT-'+String(g.group_code||'voucher').replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf');
  say('ဘောင်ချာ '+saved.length+' စောင်ကို PDF တစ်ဖိုင်အဖြစ် ထုတ်ပြီးပါပြီ။ Browser URL၊ ရက်စွဲ/အချိန်နှင့် Page နံပါတ် မထည့်ပါ။');
 }finally{
  root.innerHTML='';
  root.removeAttribute('style');
 }
}
function loadBuyer(g){$('buyerName').value=g?.buyer_name||'';$('buyerPhone').value=g?.buyer_phone||'';$('buyerAddress').value=g?.buyer_address||''}
async function saveBuyer(){if(!activeGroup||!editableGroup)return;const payload={buyer_name:$('buyerName').value.trim()||null,buyer_phone:$('buyerPhone').value.trim()||null,buyer_address:$('buyerAddress').value.trim()||null};const {data,error}=await db.from('sales_voucher_groups').update(payload).eq('id',activeGroup.id).select('*').single();if(error)throw error;activeGroup=data}
async function openGroup(id){const {data:g,error}=await db.from('sales_voucher_groups').select('*').eq('id',id).single();if(error)throw error;const {data:p,error:e}=await db.from('sales_voucher_pages').select('*').eq('group_id',id).order('page_number');if(e)throw e;activeGroup=g;loadBuyer(g);pages=p||[];activePage=null;lines=[];editableGroup=false;bulkMode=false;$('bulkEdit').disabled=false;$('editorTitle').textContent='မူရင်းအမှာစာ '+g.group_code;$('newPage').disabled=true;$('savePage').disabled=true;renderPageList();renderVoucher();say('မူရင်းဘောင်ချာများကို ကြည့်ရှုနေပါသည်။ ပြင်ဆင်လိုပါက ကူးယူပါ။')}
function renderPageList(){$('pageList').innerHTML=pages.map(p=>'<div class="pageItem"><span>'+esc(p.voucher_code)+' · '+(p.items||[]).length+' မျိုး · '+money(p.total_amount)+' ကျပ်</span>'+(editableGroup?'<button class="secondary" data-page="'+esc(p.id)+'">ပြင်ဆင်ရန်</button>':'<span class="muted">မူရင်း · မပြင်နိုင်</span>')+'</div>').join('')}
function openBlankPage(){if(!editableGroup||!activeGroup)return;activePage=null;lines=[];$('savePage').disabled=false;$('editorTitle').textContent='အမှာစာ '+activeGroup.group_code+' · ဘောင်ချာ '+(pages.length+1);renderVoucher();say('ဘောင်ချာအသစ် စတင်ပါပြီ။')}
async function startOrder(){const code='ORD-'+Date.now().toString(36).toUpperCase();const {data,error}=await db.from('sales_voucher_groups').insert({group_code:code,buyer_name:$('buyerName').value.trim()||null,buyer_phone:$('buyerPhone').value.trim()||null,buyer_address:$('buyerAddress').value.trim()||null}).select('*').single();if(error)throw error;activeGroup=data;loadBuyer(data);pages=[];editableGroup=true;bulkMode=false;$('bulkEdit').disabled=true;renderPageList();$('newPage').disabled=false;openBlankPage();await refreshGroups()}
async function copyGroup(id){const {data:oldGroup,error}=await db.from('sales_voucher_groups').select('*').eq('id',id).single();if(error)throw error;const {data:oldPages,error:pe}=await db.from('sales_voucher_pages').select('*').eq('group_id',id).order('page_number');if(pe)throw pe;const code='ORD-'+Date.now().toString(36).toUpperCase();const {data:newGroup,error:ce}=await db.from('sales_voucher_groups').insert({group_code:code,revision_of_group_id:id,buyer_name:oldGroup.buyer_name,buyer_phone:oldGroup.buyer_phone,buyer_address:oldGroup.buyer_address}).select('*').single();if(ce)throw ce;const newPages=[];for(const oldPage of(oldPages||[])){const items=(oldPage.items||[]).map(item=>{const p=products.find(x=>x.id===item.product_id);const rate=p&&p.price!=null?p.price:Number(item.rate);return{product_id:item.product_id,name:p?p.name:item.name,quantity:Number(item.quantity),rate,amount:Number(item.quantity)*rate}});const total=items.reduce((sum,x)=>sum+x.amount,0);const {data,error}=await db.from('sales_voucher_pages').insert({group_id:newGroup.id,page_number:oldPage.page_number,items,total_amount:total}).select('*').single();if(error)throw error;newPages.push(data)}activeGroup=newGroup;loadBuyer(newGroup);pages=newPages;activePage=null;lines=[];editableGroup=true;bulkMode=false;$('bulkEdit').disabled=false;$('editorTitle').textContent='မူရင်း '+oldGroup.group_code+' မှ ကူးထားသော Version';$('newPage').disabled=false;$('savePage').disabled=true;renderPageList();renderVoucher();await refreshGroups();say('မူရင်းကို မပြောင်းဘဲ လက်ရှိဈေးနှုန်းများဖြင့် Version အသစ် ဖန်တီးပြီးပါပြီ။')}
async function startBulkRevision(id){
 const {data:oldGroup,error}=await db.from('sales_voucher_groups').select('*').eq('id',id).single();if(error)throw error;
 const {data:oldPages,error:pe}=await db.from('sales_voucher_pages').select('*').eq('group_id',id).order('page_number');if(pe)throw pe;
 const code='ORD-'+Date.now().toString(36).toUpperCase();
 const {data:newGroup,error:ce}=await db.from('sales_voucher_groups').insert({group_code:code,revision_of_group_id:id,buyer_name:oldGroup.buyer_name,buyer_phone:oldGroup.buyer_phone,buyer_address:oldGroup.buyer_address}).select('*').single();if(ce)throw ce;
 const merged=new Map();
 for(const page of(oldPages||[]))for(const item of(page.items||[])){const key=item.product_id||item.name;const old=merged.get(key);if(old)old.quantity+=Number(item.quantity);else{const p=products.find(x=>x.id===item.product_id);merged.set(key,{product_id:item.product_id,name:p?p.name:item.name,quantity:Number(item.quantity),rate:p&&p.price!=null?p.price:Number(item.rate)})}}
 activeGroup=newGroup;loadBuyer(newGroup);pages=[];activePage=null;lines=[...merged.values()];editableGroup=true;bulkMode=true;$('newPage').disabled=true;$('bulkEdit').disabled=true;$('savePage').disabled=false;$('editorTitle').textContent='မူရင်း '+oldGroup.group_code+' · အစုလိုက် Version အသစ်';renderPageList();renderVoucher();await refreshGroups();say('မူရင်းဘောင်ချာများမှ ပစ္စည်းများကို စုစည်းထားပါပြီ။ ပြင်ဆင်ပြီး သိမ်းနိုင်ပါပြီ။');
}
async function savePage(){if(!activeGroup||!editableGroup)return alert('အသစ်ဖွင့်ထားသော သို့မဟုတ် ကူးထားသော အမှာစာထဲတွင်သာ သိမ်းနိုင်ပါသည်။');await saveBuyer();if(!lines.length)return alert('ပစ္စည်းအနည်းဆုံးတစ်မျိုး ထည့်ပါ။');if(bulkMode){const saved=[];for(let i=0;i<lines.length;i+=17){const chunk=lines.slice(i,i+17);const total=chunk.reduce((sum,x)=>sum+x.quantity*x.rate,0);const payload={group_id:activeGroup.id,page_number:saved.length+1,items:chunk.map(x=>({...x,amount:x.quantity*x.rate})),total_amount:total};const result=await db.from('sales_voucher_pages').insert(payload).select('*').single();if(result.error)throw result.error;saved.push(result.data)}pages=saved;bulkMode=false;activePage=null;lines=[];$('newPage').disabled=false;$('bulkEdit').disabled=false;$('savePage').disabled=true;renderPageList();renderVoucher();await refreshGroups();say('အစုလိုက်ပြင်ဆင်ထားသော ပစ္စည်းများကို ဘောင်ချာ '+pages.length+' စောင်အဖြစ် 17 မျိုးစီ ခွဲသိမ်းပြီးပါပြီ။');return}const total=lines.reduce((s,x)=>s+x.quantity*x.rate,0);const payload={group_id:activeGroup.id,page_number:activePage?.page_number||pages.length+1,items:lines.map(x=>({...x,amount:x.quantity*x.rate})),total_amount:total};const result=activePage?await db.from('sales_voucher_pages').update(payload).eq('id',activePage.id).select('*').single():await db.from('sales_voucher_pages').insert(payload).select('*').single();if(result.error)throw result.error;activePage=result.data;const i=pages.findIndex(x=>x.id===activePage.id);if(i<0)pages.push(activePage);else pages[i]=activePage;pages.sort((a,b)=>a.page_number-b.page_number);renderPageList();renderVoucher();await refreshGroups();say('ဘောင်ချာ '+activePage.voucher_code+' ကို သိမ်းဆည်းပြီးပါပြီ။')}
$('buyerName').addEventListener('input',()=>{});$('buyerPhone').addEventListener('input',()=>{});$('buyerAddress').addEventListener('input',()=>{});
$('newOrder').addEventListener('click',()=>startOrder().catch(e=>say('မအောင်မြင်ပါ: '+e.message)));
$('newPage').addEventListener('click',openBlankPage);$('bulkEdit').addEventListener('click',()=>{if(activeGroup&&!editableGroup)startBulkRevision(activeGroup.id).catch(e=>say('အစုလိုက်ပြင်ဆင်မရပါ: '+e.message));else if(activeGroup&&editableGroup)startBulkRevision(activeGroup.id).catch(e=>say('အစုလိုက်ပြင်ဆင်မရပါ: '+e.message))});$('savePage').addEventListener('click',()=>savePage().catch(e=>say('မသိမ်းနိုင်ပါ: '+e.message)));
$('productSearch').addEventListener('input',renderProducts);$('categoryList').addEventListener('click',e=>{const b=e.target.closest('[data-cat]');if(!b)return;selectedCategory=b.dataset.cat;renderCategories();renderProducts()});$('productList').addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(b)addProduct(b.dataset.add)});
$('voucherRows').addEventListener('change',e=>{const q=e.target.closest('[data-qty]');if(!q)return;const l=lines.find(x=>x.product_id===q.dataset.qty);const n=Number(q.value);if(l&&n>0&&Number.isFinite(n))l.quantity=n;renderVoucher()});
$('voucherRows').addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(b&&editableGroup){lines=lines.filter(x=>x.product_id!==b.dataset.remove);renderVoucher()}});
$('savedGroups').addEventListener('click',e=>{const pdf=e.target.closest('[data-pdf-group]');if(pdf){e.stopPropagation();exportGroupPdf(pdf.dataset.pdfGroup).catch(x=>say('PDF ထုတ်မရပါ: '+x.message));return}const c=e.target.closest('[data-copy-group]');if(c){copyGroup(c.dataset.copyGroup).catch(x=>say('ကူးယူမရပါ: '+x.message));return}const b=e.target.closest('[data-group]');if(b)openGroup(b.dataset.group).catch(x=>say(x.message))});
$('pageList').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(!b||!editableGroup)return;activePage=pages.find(x=>x.id===b.dataset.page);lines=(activePage.items||[]).map(x=>({product_id:x.product_id,name:x.name,quantity:Number(x.quantity),rate:Number(x.rate)}));$('savePage').disabled=false;$('editorTitle').textContent='ဘောင်ချာပြင်ဆင်ရန်';renderVoucher();say('ပြင်ဆင်ရန် ဘောင်ချာကို ဖွင့်ထားပါသည်။')});
(async()=>{try{await loadProducts();await refreshGroups()}catch(e){say('စာရင်းဖတ်မရပါ: '+e.message)}})();
