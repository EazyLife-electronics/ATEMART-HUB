import { alertDialog } from "./ui.js?v=20261221a";
import { auth, db } from "./auth.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection, doc, addDoc, onSnapshot, query, orderBy, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = n => "₦" + Number(n || 0).toLocaleString("en-NG");
let products=[], suppliers=[], purchases=[], stops=[], started=false;
function render() {
  const panel=$("pu"); if(!panel)return;
  panel.innerHTML =
    '<div class="card"><h2 style="margin-top:0">Receive a purchase</h2><p class="mut">Record stock received from a supplier. Receiving a purchase increases private inventory and writes an audit movement. It does not change public availability.</p>' +
    '<form id="purchaseForm"><label>Supplier</label><select id="purchaseSupplier" required><option value="">Choose supplier</option>'+suppliers.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join("")+'</select>' +
    '<label>Product</label><select id="purchaseProduct" required><option value="">Choose product</option>'+products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' ('+esc(p.unit||"unit")+')</option>').join("")+'</select>' +
    '<div class="two"><div><label>Quantity received</label><input id="purchaseQty" type="number" min="1" step="1" required placeholder="e.g. 20"></div><div><label>Cost per unit (₦)</label><input id="purchaseCost" type="number" min="0" step="0.01" required placeholder="e.g. 12500"></div></div>' +
    '<label>Invoice / reference (optional)</label><input id="purchaseRef" maxlength="100" placeholder="Supplier invoice number">' +
    '<label>Notes (optional)</label><textarea id="purchaseNotes" rows="2" maxlength="500" placeholder="Delivery condition, batch details…"></textarea>' +
    '<p class="mut" id="purchaseTotal">Total purchase cost: ₦0</p><button type="submit" id="purchaseSubmit">Receive stock</button></form></div>' +
    '<div class="card"><h2 style="margin-top:0">Suppliers</h2><form id="supplierForm"><label>Supplier / business name</label><input id="supplierName" required maxlength="120" placeholder="Supplier name"><div class="two"><div><label>Phone</label><input id="supplierPhone" maxlength="30" placeholder="Phone number"></div><div><label>Location</label><input id="supplierLocation" maxlength="160" placeholder="Market / address"></div></div><label>Notes</label><input id="supplierNotes" maxlength="300" placeholder="Products supplied, contact person…"><button type="submit">Add supplier</button></form><div id="supplierList" style="margin-top:12px"></div></div>' +
    '<div class="card"><h2 style="margin-top:0">Purchase history</h2><div id="purchaseList"></div></div>';
  $("purchaseQty").addEventListener("input",total); $("purchaseCost").addEventListener("input",total);
  $("purchaseForm").onsubmit=receivePurchase;
  $("supplierForm").onsubmit=addSupplier;
  $("supplierList").innerHTML=suppliers.map(s=>'<div class="mq"><strong>'+esc(s.name)+'</strong><span class="mut">'+esc(s.phone||"")+'</span><span class="mut">'+esc(s.location||"")+'</span></div>').join("")||'<p class="mut">No suppliers added yet.</p>';
  $("purchaseList").innerHTML=purchases.slice(0,30).map(p=>'<div class="mq"><strong>'+esc(p.productName||"Product")+'</strong><span>'+Number(p.quantity||0)+' '+esc(p.unit||"")+'</span><span class="mut">'+esc(p.supplierName||"Supplier")+' · '+money(p.totalCost)+'</span><span class="mut">'+esc(p.reference||"")+'</span></div>').join("")||'<p class="mut">No purchases recorded yet.</p>';
}
function total(){const q=Number($("purchaseQty")?.value||0),c=Number($("purchaseCost")?.value||0);const el=$("purchaseTotal");if(el)el.textContent="Total purchase cost: "+money(q*c);}
async function addSupplier(e){
  e.preventDefault();
  const name=$("supplierName").value.trim(); if(!name)return;
  try{
    await addDoc(collection(db,"suppliers"),{name,phone:$("supplierPhone").value.trim(),location:$("supplierLocation").value.trim(),notes:$("supplierNotes").value.trim(),active:true,createdAt:serverTimestamp(),createdBy:auth.currentUser.uid});
    e.target.reset();
  }catch(err){alertDialog("Could not save supplier: "+err.message);}
}
async function receivePurchase(e){
  e.preventDefault();
  const supplierId=$("purchaseSupplier").value, productId=$("purchaseProduct").value;
  const qty=Number($("purchaseQty").value), unitCost=Number($("purchaseCost").value);
  if(!supplierId||!productId||!Number.isInteger(qty)||qty<=0||!Number.isFinite(unitCost)||unitCost<0){alertDialog("Choose a supplier and product, then enter a valid whole-number quantity and unit cost.");return;}
  const supplier=suppliers.find(x=>x.id===supplierId), product=products.find(x=>x.id===productId);
  if(!supplier||!product){alertDialog("The selected supplier or product is no longer available. Refresh and try again.");return;}
  const inventoryRef=doc(db,"inventory",productId), purchaseRef=doc(collection(db,"purchases")), movementRef=doc(collection(db,"inventoryMovements"));
  const reference=$("purchaseRef").value.trim(), notes=$("purchaseNotes").value.trim();
  const btn=$("purchaseSubmit");btn.disabled=true;btn.textContent="Saving…";
  try{
    await runTransaction(db,async tx=>{
      const [invSnap,supplierSnap,productSnap]=await Promise.all([tx.get(inventoryRef),tx.get(doc(db,"suppliers",supplierId)),tx.get(doc(db,"products",productId))]);
      if(!supplierSnap.exists()||supplierSnap.data().active===false)throw new Error("Supplier is no longer active.");
      if(!productSnap.exists())throw new Error("Product no longer exists.");
      const old=invSnap.exists()?invSnap.data():{}, before=Math.max(0,Number(old.quantityOnHand)||0), after=before+qty;
      const latestProduct=productSnap.data();
      tx.set(inventoryRef,{productId,productName:latestProduct.name||product.name,unit:latestProduct.unit||product.unit||"unit",quantityOnHand:after,reorderLevel:old.reorderLevel==null?2:Math.max(0,Number(old.reorderLevel)||0),costPrice:unitCost,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid},{merge:true});
      tx.set(purchaseRef,{supplierId,supplierName:supplier.name,productId,productName:latestProduct.name||product.name,unit:latestProduct.unit||product.unit||"unit",quantity:qty,unitCost,totalCost:qty*unitCost,reference,notes,status:"received",createdAt:serverTimestamp(),createdBy:auth.currentUser.uid});
      tx.set(movementRef,{productId,productName:latestProduct.name||product.name,unit:latestProduct.unit||product.unit||"unit",type:"purchase_received",quantity:qty,previousQty:before,newQty:after,reason:"Supplier purchase received",reference:reference||supplier.name,purchaseId:purchaseRef.id,supplierId,supplierName:supplier.name,unitCost,totalCost:qty*unitCost,createdAt:serverTimestamp(),createdBy:auth.currentUser.uid});
    });
    e.target.reset();total();alertDialog("Purchase received. Inventory and movement history have been updated.");
  }catch(err){alertDialog("Purchase was not received: "+err.message);}
  finally{if($("purchaseSubmit")){$("purchaseSubmit").disabled=false;$("purchaseSubmit").textContent="Receive stock";}}
}
onAuthStateChanged(auth,user=>{if(!user)stopPurchases();});
export function initPurchases(){
  if(started)return;started=true;
  stops.push(onSnapshot(query(collection(db,"products"),orderBy("name")),s=>{products=s.docs.map(d=>({id:d.id,...d.data()}));render();}));
  stops.push(onSnapshot(query(collection(db,"suppliers"),orderBy("name")),s=>{suppliers=s.docs.map(d=>({id:d.id,...d.data()}));render();}));
  stops.push(onSnapshot(query(collection(db,"purchases"),orderBy("createdAt","desc")),s=>{purchases=s.docs.map(d=>({id:d.id,...d.data()}));render();}));
}
export function stopPurchases(){stops.forEach(fn=>fn());stops=[];started=false;products=[];suppliers=[];purchases=[];}
