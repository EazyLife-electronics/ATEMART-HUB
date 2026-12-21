import { db } from "./auth.js";
import { doc, getDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { initTheme, mountSwitch } from "./theme.js?v=20261221d";
const ref=doc(db,"siteSettings","theme");
const readTheme=async()=>{const s=await getDoc(ref);return s.exists()?s.data():null;};
const path=location.pathname.toLowerCase();
const surface=path.includes("admin")?"admin":path.includes("staff")?"staff":"shop";
const ctl=initTheme({surface,getSettings:readTheme});

// Keep the appearance control at the far end of the header and prevent
// header controls from wrapping onto a second line on narrow screens.
const style=document.createElement("style");
style.textContent=`
#atemartThemeSwitch{order:999!important;flex:0 0 auto!important;margin-left:4px!important}
header .bar{flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none}
header .bar::-webkit-scrollbar,.top::-webkit-scrollbar{display:none}
header .bar>.sw{flex:1 1 0;min-width:48px}
.top{flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:none;min-width:0}
.top>h1{font-size:clamp(14px,4vw,22px);white-space:nowrap;flex:0 0 auto}
.top>.acts,.top>div{flex-wrap:nowrap!important;white-space:nowrap;min-width:0}
.top>.acts{gap:4px!important}
.top .shoplink{white-space:nowrap;padding-left:4px!important;padding-right:4px!important}
`;
document.head.appendChild(style);

const host=document.createElement("div");host.id="atemartThemeSwitch";
host.style.cssText="position:relative;z-index:40;flex:0 0 auto;display:flex;align-items:center;margin-left:4px;order:999";
const target=surface==="shop"?(document.querySelector("header .bar")||document.querySelector("header")):surface==="staff"?(document.querySelector(".top .acts")||document.querySelector(".top")):(document.querySelector(".top > div")||document.querySelector(".top"));
if(target){target.appendChild(host);mountSwitch(host);}else{document.body.prepend(host);mountSwitch(host);}
let first=true;onSnapshot(ref,s=>{if(!first)ctl?.refresh(s.exists()?s.data():null);first=false;},()=>{});
