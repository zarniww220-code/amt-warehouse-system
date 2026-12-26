'use strict';
const db=window.supabase.createClient('https://abzjkwzbxstlvcxkvxep.supabase.co','sb_publishable_pUaMchvFlefj17f8AhtlVQ_wvOxhSWY',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:2});
let savedGroups=[];
let pagesByGroup=new Map();
function renderList(){
 const list=document.getElementById('voucherList');
 const html=savedGroups.map(g=>{
  const ps=pagesByGroup.get(g.id)||[];
  const total=ps.reduce((sum,p)=>sum+Number(p.total_amount||0),0);
  return '<button class="groupCard" type="button" data-open-group="'+esc(g.id)+'"><div class="groupTitle">'+esc(g.group_code)+'</div><div class="groupMeta"><span>ဘောင်ချာ '+ps.length+' စောင်</span><span class="groupTotal">'+money(total)+' ကျပ်</span></div><div class="groupMeta"><span>အသေးစိတ်ကြည့်ရန်</span><span>›</span></div></button>';
 }).join('');
 list.innerHTML=html||'<div class="empty">သိမ်းဆည်းထားသော ဘောင်ချာမရှိသေးပါ။</div>';
}
function renderDetails(groupId){
 const g=savedGroups.find(x=>x.id===groupId);
 const ps=pagesByGroup.get(groupId)||[];
 if(!g||!ps.length)return;
 document.getElementById('detailGroupTitle').textContent=g.group_code;
 document.getElementById('voucherDetailPages').innerHTML='<section class="card"><div>ဝယ်သူအမည်: '+esc(g.buyer_name||'')+'<br>လိပ်စာ: '+esc(g.buyer_address||'')+'<br>ဖုန်း: '+esc(g.buyer_phone||'')+'<br>နေ့စွဲ: '+esc(new Date(g.created_at).toLocaleDateString('en-GB'))+'</div></section>'+ps.map(p=>'<section class="card"><div class="pagehead"><b>'+esc(p.voucher_code)+'</b><span>ဘောင်ချာ '+p.page_number+'</span></div><div class="tableWrap"><table><thead><tr><th>စဉ်</th><th>အမျိုးအမည်</th><th class="num">ဦးရေ</th><th class="num">နှုန်း</th><th class="num">သင့်ငွေ</th></tr></thead><tbody>'+(p.items||[]).map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(x.name)+'</td><td class="num">'+money(x.quantity)+'</td><td class="num">'+money(x.rate)+'</td><td class="num">'+money(x.amount??x.quantity*x.rate)+'</td></tr>').join('')+'</tbody></table></div><div class="total"><span>စုစုပေါင်း</span><b>'+money(p.total_amount)+' ကျပ်</b></div></section>').join('');
 document.getElementById('voucherList').hidden=true;
 document.getElementById('voucherDetail').hidden=false;
 window.scrollTo(0,0);
}
async function load(){
 const {data:groups,error}=await db.from('sales_voucher_groups').select('id,group_code,created_at,buyer_name,buyer_phone,buyer_address').order('created_at',{ascending:false});
 if(error)throw error;
 const {data:pages,error:e}=await db.from('sales_voucher_pages').select('id,group_id,page_number,voucher_code,items,total_amount,created_at').order('page_number');
 if(e)throw e;
 pagesByGroup=new Map();
 (pages||[]).filter(p=>Array.isArray(p.items)&&p.items.length>0).forEach(p=>{if(!pagesByGroup.has(p.group_id))pagesByGroup.set(p.group_id,[]);pagesByGroup.get(p.group_id).push(p)});
 savedGroups=(groups||[]).filter(g=>(pagesByGroup.get(g.id)||[]).length>0);
 renderList();
}
document.getElementById('voucherList').addEventListener('click',e=>{const b=e.target.closest('[data-open-group]');if(b)renderDetails(b.dataset.openGroup)});
document.getElementById('voucherListBack').addEventListener('click',()=>{document.getElementById('voucherDetail').hidden=true;document.getElementById('voucherList').hidden=false;window.scrollTo(0,0)});
load().catch(e=>document.getElementById('voucherList').innerHTML='<div class="empty">စာရင်းဖတ်မရပါ: '+esc(e.message)+'</div>');
