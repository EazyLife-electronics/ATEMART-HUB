import { auth, db } from "./auth.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, onSnapshot, query, orderBy } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $=id=>document.getElementById(id);
const money=n=>"₦"+Number(n||0).toLocaleString("en-NG");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let orders=[],stock=[],stops=[],started=false;
const dateOf=v=>{if(!v)return null;const d=typeof v.toDate==="function"?v.toDate():new Date(v);return Number.isNaN(d.getTime())?null:d;};
function render(){
 const el=$("dashStockInsights");if(!el)return;
 const since=new Date();since.setDate(since.getDate()-30);
 const sold=new Map();
 orders.filter(o=>["confirmed","dispatched","delivered"].includes(String(o.status||"").toLowerCase())).forEach(o=>{
  const d=dateOf(o.createdAt);if(!d||d<since)return;
  (o.items||[]).forEach(i=>{const id=String(i.id||"");if(!id)return;sold.set(id,(sold.get(id)||0)+(Number(i.qty)||0));});
 });
 const rows=stock.map(s=>{
  const onHand=Math.max(0,Number(s.quantityOnHand)||0),daily=(sold.get(s.productId)||0)/30;
  const reorder=Math.max(0,Number(s.reorderLevel)||0),cover=daily>0?onHand/daily:null;
  const target=Math.max(reorder,Math.ceil(daily*14));
  const suggest=Math.max(0,target-onHand);
  return {...s,onHand,daily,cover,suggest};
 }).filter(x=>x.onHand<=x.reorderLevel||x.cover!==null&&x.cover<=7||x.suggest>0)
 .sort((a,b)=>(a.cover??999)-(b.cover??999));
 if(!stock.length){el.innerHTML='<p class="mut">No inventory records yet. Add stock records in Inventory to activate reorder guidance.</p>';return;}
 el.innerHTML=!rows.length?'<p class="mut">No immediate reorder alerts. Stock levels currently exceed reorder thresholds and estimated seven-day demand.</p>':
 rows.slice(0,15).map(x=>{
  const label=x.onHand<=x.reorderLevel?"At/below reorder level":x.cover!==null&&x.cover<=7?"Low sales coverage":"Replenishment suggested";
  const tone=x.onHand<=x.reorderLevel?"bad":"warn";
  return '<div style="padding:10px 0;border-top:1px solid var(--line)"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><strong>'+esc(x.productName||x.productId)+'</strong><span class="bdg '+tone+'">'+label+'</span></div><div class="mut">On hand: '+x.onHand+' '+esc(x.unit||"units")+' · 30-day average: '+x.daily.toFixed(1)+'/day · '+(x.cover===null?"No recent sales":x.cover.toFixed(1)+" days cover")+'</div><div><strong>Suggested replenishment: '+x.suggest+' '+esc(x.unit||"units")+'</strong></div></div>';
 }).join("")+'<p class="mut">Target stock is up to 14 days of recent average demand, subject to the configured reorder level. Check supplier pack sizes and actual availability before ordering.</p>';
}
export function initStockInsights(){
 if(started)return;started=true;
 stops.push(onSnapshot(query(collection(db,"orders"),orderBy("createdAt","desc")),s=>{orders=s.docs.map(d=>({id:d.id,...d.data()}));render();},e=>{const el=$("dashStockInsights");if(el)el.innerHTML='<p class="err">Could not calculate sales trends: '+esc(e.message)+'</p>';}));
 stops.push(onSnapshot(collection(db,"inventory"),s=>{stock=s.docs.map(d=>({productId:d.id,...d.data()}));render();},e=>{const el=$("dashStockInsights");if(el)el.innerHTML='<p class="err">Could not load stock records: '+esc(e.message)+'</p>';}));
}
onAuthStateChanged(auth,u=>{if(!u){stops.forEach(fn=>fn());stops=[];started=false;orders=[];stock=[];}});
