/* AMT Sales Voucher Trial — read-only product/price lookup; no stock writes */
'use strict';
const SUPABASE_URL='https://abzjkwzbxstlvcxkvxep.supabase.co';
const SUPABASE_KEY='sb_publishable_pUaMchvFlefj17f8AhtlVQ_wvOxhSWY';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:2});
const client=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
let products=[],categories=[],priceByProduct=new Map(),selectedCategory='all',lines=[];

function resolvePrice(product,units){
 // Follow the current AMT customer-facing price source: use the one active
 // saved selling price when present; otherwise fall back to product price.
 // No unit name or selector is ever shown in this voucher.
 const prices=[...new Set(units.filter(u=>!u.is_archived&&u.selling_price!==null&&u.selling_price!==undefined).map(u=>Number(u.selling_price)))];
 if(prices.length===1)return prices[0];
 if(prices.length>1)return null;
 return product.selling_price===null||product.selling_price===undefined?null:Number(product.selling_price);
}
async function load(){
 if(!client)throw new Error('Database ချိတ်ဆက်မရပါ။ Internet ချိတ်ပြီး ပြန်စမ်းပါ။');
 const [p,c,u]=await Promise.all([
  client.from('products').select('id,name,category_id,is_archived,selling_price').eq('is_archived',false).order('name'),
  client.from('categories').select('id,name,sort_order,is_archived').eq('is_archived',false).order('sort_order').order('name'),
  client.from('product_units').select('product_id,is_archived,selling_price')
 ]);
 for(const [r,label] of [[p,'ပစ္စည်း'],[c,'အမျိုးအစား'],[u,'ဈေးနှုန်း']])if(r.error)throw new Error(label+' စာရင်းဖတ်မရပါ: '+r.error.message);
 categories=c.data||[];
 const grouped=new Map();
 for(const unit of (u.data||[])){if(!grouped.has(unit.product_id))grouped.set(unit.product_id,[]);grouped.get(unit.product_id).push(unit);}
 products=(p.data||[]).map(product=>({...product,price:resolvePrice(product,grouped.get(product.id)||[])}));
 renderCategories();renderProducts();
}
function renderCategories(){
 const available=categories.filter(cat=>products.some(p=>p.category_id===cat.id));
 $('categoryList').innerHTML='<button type="button" class="'+(selectedCategory==='all'?'active':'')+'" data-category="all">အားလုံး</button>'+
 available.map(c=>'<button type="button" class="'+(selectedCategory===c.id?'active':'')+'" data-category="'+esc(c.id)+'">'+esc(c.name)+'</button>').join('');
}
function filteredProducts(){
 const q=$('productSearch').value.trim().toLocaleLowerCase();
 return products.filter(p=>(selectedCategory==='all'||p.category_id===selectedCategory)&&(!q||p.name.toLocaleLowerCase().includes(q)));
}
function renderProducts(){
 const rows=filteredProducts();
 $('productList').innerHTML=rows.map(p=>'<button type="button" class="product" data-add-product="'+esc(p.id)+'" '+(p.price===null?'disabled':'')+'>'+
  '<span class="productName">'+esc(p.name)+'</span>'+
  (p.price===null?'<span class="productUnavailable">ဈေးနှုန်း မသတ်မှတ်ရသေး</span>':'<span class="productPrice">'+money(p.price)+'</span>')+
  '</button>').join('')||'<div class="empty">ပစ္စည်း မတွေ့ပါ။</div>';
}
function addProduct(id){
 const p=products.find(x=>x.id===id);if(!p||p.price===null)return;
 const existing=lines.find(x=>x.id===id);
 if(existing){existing.qty+=1;renderVoucher();return;}
 if(lines.length>=17){alert('ဘောင်ချာတစ်စောင်တွင် ပစ္စည်း 17 မျိုးအထိသာ ထည့်နိုင်ပါသည်။');return;}
 lines.push({id:p.id,name:p.name,price:p.price,qty:1});renderVoucher();
}
function renderVoucher(){
 $('voucherRows').innerHTML=lines.length?lines.map((line,i)=>'<tr>'+
  '<td>'+(i+1)+'</td><td class="product">'+esc(line.name)+'</td>'+
  '<td class="num"><input class="qtyInput" type="number" inputmode="decimal" min="0.01" step="any" value="'+esc(line.qty)+'" data-qty="'+esc(line.id)+'" aria-label="ဦးရေ"></td>'+
  '<td class="num">'+money(line.price)+'</td><td class="num">'+money(line.price*line.qty)+'</td>'+
  '<td><button type="button" class="remove" data-remove="'+esc(line.id)+'">ဖယ်</button></td></tr>').join(''):'<tr><td colspan="6" class="empty">ပစ္စည်း မထည့်ရသေးပါ။</td></tr>';
 $('grandTotal').textContent=money(lines.reduce((sum,line)=>sum+line.price*line.qty,0));
 $('lineCount').textContent='ပစ္စည်း '+lines.length+' / 17 မျိုး';
}
$('categoryList').addEventListener('click',e=>{const b=e.target.closest('[data-category]');if(!b)return;selectedCategory=b.dataset.category;renderCategories();renderProducts();});
$('productSearch').addEventListener('input',renderProducts);
$('productList').addEventListener('click',e=>{const b=e.target.closest('[data-add-product]');if(b)addProduct(b.dataset.addProduct);});
$('voucherRows').addEventListener('input',e=>{
 const input=e.target.closest('[data-qty]');if(!input)return;
 const line=lines.find(x=>x.id===input.dataset.qty);if(!line)return;
 const qty=Number(input.value);if(Number.isFinite(qty)&&qty>0)line.qty=qty;
 const total=lines.reduce((sum,x)=>sum+x.price*x.qty,0);
 $('grandTotal').textContent=money(total);
 const row=input.closest('tr');row.children[4].textContent=money(line.price*line.qty);
});
$('voucherRows').addEventListener('change',e=>{
 const input=e.target.closest('[data-qty]');if(!input)return;
 const line=lines.find(x=>x.id===input.dataset.qty);if(!line)return;
 const qty=Number(input.value);if(!Number.isFinite(qty)||qty<=0){input.value=line.qty;return;}
 line.qty=qty;renderVoucher();
});
$('voucherRows').addEventListener('click',e=>{
 const b=e.target.closest('[data-remove]');if(!b)return;
 lines=lines.filter(x=>x.id!==b.dataset.remove);renderVoucher();
});
$('openPicker').addEventListener('click',()=>$('picker').scrollIntoView({behavior:'smooth',block:'start'}));
$('clearVoucher').addEventListener('click',()=>{if(!lines.length)return;if(confirm('ဘောင်ချာထဲက ပစ္စည်းအားလုံးကို ဖယ်မလား။')){lines=[];renderVoucher();}});
renderVoucher();
load().catch(error=>{$('productList').innerHTML='<div class="empty">'+esc(error.message)+'</div>';console.error(error);});
