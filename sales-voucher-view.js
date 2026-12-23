'use strict';
const db=window.supabase.createClient('https://abzjkwzbxstlvcxkvxep.supabase.co','sb_publishable_pUaMchvFlefj17f8AhtlVQ_wvOxhSWY',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:2});
async function load(){
 const {data:groups,error}=await db.from('sales_voucher_groups').select('id,group_code,created_at').order('created_at',{ascending:false});
 if(error)throw error;
 const {data:pages,error:e}=await db.from('sales_voucher_pages').select('id,group_id,page_number,voucher_code,items,total_amount,created_at').order('page_number');
 if(e)throw e;
 const by=new Map();(pages||[]).forEach(p=>{if(!by.has(p.group_id))by.set(p.group_id,[]);by.get(p.group_id).push(p)});
 const html=(groups||[]).map(g=>{
  const ps=by.get(g.id)||[];
  const pageHtml=ps.map(p=>'<div class="page"><div class="pagehead"><b>'+esc(p.voucher_code)+'</b><span>ဘောင်ချာ '+p.page_number+'</span></div><div class="tableWrap"><table><thead><tr><th>စဉ်</th><th>အမျိုးအမည်</th><th class="num">ဦးရေ</th><th class="num">နှုန်း</th><th class="num">သင့်ငွေ</th></tr></thead><tbody>'+(p.items||[]).map((x,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(x.name)+'</td><td class="num">'+money(x.quantity)+'</td><td class="num">'+money(x.rate)+'</td><td class="num">'+money(x.amount??x.quantity*x.rate)+'</td></tr>').join('')+'</tbody></table></div><div class="total"><span>စုစုပေါင်း</span><b>'+money(p.total_amount)+' ကျပ်</b></div></div>').join('');
  return '<section class="card"><div class="group">'+esc(g.group_code)+'</div>'+(pageHtml||'<div class="empty">ဤအမှာစာတွင် ဘောင်ချာမရှိသေးပါ။</div>')+'</section>';
 }).join('');
 document.getElementById('voucherList').innerHTML=html||'<div class="empty">သိမ်းဆည်းထားသော ဘောင်ချာမရှိသေးပါ။</div>';
}
load().catch(e=>document.getElementById('voucherList').innerHTML='<div class="empty">စာရင်းဖတ်မရပါ: '+esc(e.message)+'</div>');
