import { alertDialog } from "./ui.js?v=20261221a";
import { auth, db } from "./auth.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, onSnapshot, query, orderBy } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
const $=id=>document.getElementById(id), money=n=>"₦"+Number(n||0).toLocaleString("en-NG");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let orders=[],inventory=new Map(),stops=[],started=false;
const approved=o=>["confirmed","dispatched","delivered"].includes(String(o.status||"").toLowerCase());
function asDate(v){if(!v)return null;const d=typeof v.toDate==="function"?v.toDate():new Date(v);return Number.isNaN(d.getTime())?null:d;}
function localDate(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");}
function render(){
 const panel=$("rp");if(!panel)return;
 if(!panel.querySelector("#reportForm")){
  const now=new Date(),first=new Date(now.getFullYear(),now.getMonth(),1);
  panel.innerHTML='<div class="card"><h2 style="margin-top:0">Sales &amp; profit report</h2><p class="mut">Reports count confirmed, out-for-delivery and delivered orders only. Gross profit is an estimate using the latest recorded inventory cost per product.</p><form id="reportForm"><div class="two"><div><label>From</label><input id="reportFrom" type="date" value="'+localDate(first)+'" required></div><div><label>To</label><input id="reportTo" type="date" value="'+localDate(now)+'" required></div></div><div class="acts"><button type="submit">Generate report</button><button type="button" class="sec" id="reportCsv">Export CSV</button></div></form></div><div id="reportOutput"></div>';
  $("reportForm").onsubmit=e=>{e.preventDefault();draw();};
  $("reportCsv").onclick=exportCsv;
 }
 draw();
}
function getRows(){
 const from=$("reportFrom")?.value,to=$("reportTo")?.value;
 if(!from||!to||from>to)return {error:"Choose a valid date range."};
 const start=new Date(from+"T00:00:00"),end=new Date(to+"T00:00:00");end.setDate(end.getDate()+1);
 const rows=orders.filter(o=>{if(!approved(o))return false;const d=asDate(o.createdAt);return d&&d>=start&&d<end;}).map(o=>{
  let cogs=0;const productCosts=[];
  (o.items||[]).forEach(i=>{const id=String(i.id||""),qty=Number(i.qty)||0,cost=Number(inventory.get(id)?.costPrice)||0;cogs+=qty*cost;productCosts.push({id,name:i.name||"Product",qty,sales:Number(i.lineTotal)||qty*(Number(i.price)||0),cogs:qty*cost});});
  const revenue=Number(o.total)||0,paid=Math.min(revenue,Math.max(0,Number(o.paymentTotal)||0));
  return {order:o,date:asDate(o.createdAt),revenue,paid,balance:Math.max(0,revenue-paid),cogs,profit:revenue-cogs,productCosts};
 });
 return {rows};
}
function draw(){
 const out=$("reportOutput");if(!out)return;
 const result=getRows();if(result.error){out.innerHTML='<div class="card err">'+esc(result.error)+'</div>';return;}
 const rows=result.rows,rev=rows.reduce((s,x)=>s+x.revenue,0),paid=rows.reduce((s,x)=>s+x.paid,0),balance=rows.reduce((s,x)=>s+x.balance,0),cogs=rows.reduce((s,x)=>s+x.cogs,0),profit=rev-cogs;
 const products=new Map(),staff=new Map();
 rows.forEach(x=>{
  x.productCosts.forEach(p=>{const r=products.get(p.id)||{name:p.name,qty:0,sales:0};r.qty+=p.qty;r.sales+=p.sales;products.set(p.id,r);});
  const key=x.order.salesmanId||"direct",name=x.order.salesmanName||(x.order.createdByUid?"Staff sale":"Online / direct"),r=staff.get(key)||{name,orders:0,sales:0};r.orders++;r.sales+=x.revenue;staff.set(key,r);
 });
 const top=[...products.values()].sort((a,b)=>b.sales-a.sales).slice(0,10),sellers=[...staff.values()].sort((a,b)=>b.sales-a.sales);
 out.innerHTML='<div class="two"><div class="card"><div class="mut">Sales</div><h2>'+money(rev)+'</h2></div><div class="card"><div class="mut">Collected</div><h2>'+money(paid)+'</h2></div><div class="card"><div class="mut">Receivables</div><h2>'+money(balance)+'</h2></div><div class="card"><div class="mut">Estimated cost of goods</div><h2>'+money(cogs)+'</h2></div><div class="card"><div class="mut">Estimated gross profit</div><h2>'+money(profit)+'</h2></div><div class="card"><div class="mut">Approved orders</div><h2>'+rows.length+'</h2></div></div>'+
 '<div class="card"><h2 style="margin-top:0">Best-selling products</h2>'+top.map((x,i)=>'<div class="mq"><strong>'+(i+1)+'. '+esc(x.name)+'</strong><span>'+x.qty+' units</span><span class="mut">'+money(x.sales)+'</span></div>').join("")+'</div>'+
 '<div class="card"><h2 style="margin-top:0">Sales performance</h2>'+sellers.map(x=>'<div class="mq"><strong>'+esc(x.name)+'</strong><span>'+x.orders+' orders</span><span class="mut">'+money(x.sales)+'</span></div>').join("")+'</div>'+
 '<div class="card"><h2 style="margin-top:0">Order breakdown</h2>'+rows.map(x=>'<div class="mq"><strong>'+esc(x.order.trackingCode||x.order.id)+'</strong><span>'+esc(x.order.name||"Customer")+'</span><span>'+money(x.revenue)+'</span><span class="mut">COGS '+money(x.cogs)+' · Profit '+money(x.profit)+'</span></div>').join("")+'</div>';
}
function csvCell(v){return '"'+String(v??"").replace(/"/g,'""')+'"';}
function exportCsv(){
 const result=getRows();if(result.error){alertDialog(result.error);return;}
 const data=[["Date","Order","Customer","Phone","Status","Salesperson","Sales","Collected","Balance","Estimated COGS","Estimated Gross Profit"]];
 result.rows.forEach(x=>data.push([x.date.toLocaleString("en-NG"),x.order.trackingCode||x.order.id,x.order.name,x.order.phone,x.order.status,x.order.salesmanName||"Online / direct",x.revenue,x.paid,x.balance,x.cogs,x.profit]));
 const csv=data.map(row=>row.map(csvCell).join(",")).join("\r\n");
 const blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download="atemart-sales-report-"+$("reportFrom").value+"-to-"+$("reportTo").value+".csv";a.click();URL.revokeObjectURL(url);
}
onAuthStateChanged(auth,user=>{if(!user)stopReports();});
export function initReports(){
 if(started)return;started=true;
 stops.push(onSnapshot(query(collection(db,"orders"),orderBy("createdAt","desc")),s=>{orders=s.docs.map(d=>({id:d.id,...d.data()}));render();},e=>{const p=$("rp");if(p)p.innerHTML='<div class="card err">Could not load orders: '+esc(e.message)+'</div>';}));
 stops.push(onSnapshot(collection(db,"inventory"),s=>{inventory=new Map(s.docs.map(d=>[d.id,d.data()]));render();},e=>{const p=$("rp");if(p)p.innerHTML='<div class="card err">Could not load costs: '+esc(e.message)+'</div>';}));
}
export function stopReports(){stops.forEach(fn=>fn());stops=[];started=false;orders=[];inventory=new Map();}
