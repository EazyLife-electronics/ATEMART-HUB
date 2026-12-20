import { db } from "./auth.js";
import { doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { initTheme, mountSwitch } from "./theme.js";
const ref=doc(db,"siteSettings","theme");
const readTheme=async()=>{const s=await getDoc(ref);return s.exists()?s.data():null;};
const path=location.pathname.toLowerCase();
const surface=path.includes("admin")?"admin":path.includes("staff")?"staff":"shop";
const ctl=initTheme({surface,getSettings:readTheme});
const host=document.createElement("div");host.id="atemartThemeSwitch";
host.style.cssText="position:relative;z-index:40;flex:0 0 auto;display:flex;align-items:center;margin-left:8px";
const target=surface==="shop"?(document.querySelector("header .bar")||document.querySelector("header")):surface==="staff"?(document.querySelector(".top .acts")||document.querySelector(".top")):(document.querySelector(".top > div")||document.querySelector(".top"));
if(target){target.appendChild(host);mountSwitch(host);}else{document.body.prepend(host);mountSwitch(host);}
let first=true;onSnapshot(ref,s=>{if(!first)ctl?.refresh(s.exists()?s.data():null);first=false;},()=>{});