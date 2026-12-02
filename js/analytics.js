/* INTERNAL TRAFFIC FILTER (18 Oct 2026, runs before the analytics below).
   - Opening any page with ?me=on marks this browser as ours (Ali, Hussain):
     one "internal" event goes out so stats.html can drop this device's past
     visits too, and after that no analytics event leaves this browser.
     ?me=off undoes it.
   - Browsers driven by automation (navigator.webdriver: test runs, headless
     crawlers) never send analytics events.
   - The installed app (home screen) has no address bar for ?me=on, so tapping
     the logo 7 times within 5 seconds does the same thing anywhere (19 Oct).
   Only POSTs to /rest/v1/events are stopped: reviews, accounts and saves work. */
(function(){try{var q=new URLSearchParams(location.search).get("me");if(q==="on")localStorage.setItem("oman_internal","1");if(q==="off"){localStorage.removeItem("oman_internal");localStorage.removeItem("oman_internal_sent")}}catch(e){}
function say(t){function go(){try{var d=document.createElement("div");d.textContent=t;d.setAttribute("role","status");d.style.cssText="position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483647;background:#202124;color:#fff;font:600 14px/1.4 system-ui,sans-serif;padding:12px 18px;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.3);max-width:88vw;text-align:center";document.body.appendChild(d);setTimeout(function(){d.remove()},3800)}catch(e){}}document.body?go():document.addEventListener("DOMContentLoaded",go)}
try{var taps=[];document.addEventListener("click",function(ev){try{if(!ev.target||!ev.target.closest||!ev.target.closest(".brand"))return;var n=Date.now();taps=taps.filter(function(x){return n-x<5000});taps.push(n);if(taps.length<7)return;taps=[];if(localStorage.getItem("oman_internal")==="1"){say("✓ This phone is already not counted in the stats.");return}localStorage.setItem("oman_internal","1");sessionStorage.setItem("oman_me_said","1");location.reload()}catch(e){}},true)}catch(e){}
var mine=false;try{mine=localStorage.getItem("oman_internal")==="1"}catch(e){}
try{if(mine&&sessionStorage.getItem("oman_me_said")){sessionStorage.removeItem("oman_me_said");say("✓ Done. This phone is no longer counted in the stats.")}}catch(e){}var bot=!!navigator.webdriver||/Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot|Mediapartners-Google|Chrome-Lighthouse|Lighthouse|HeadlessChrome|PageSpeed|bingbot|BingPreview|adidxbot|facebookexternalhit|meta-externalagent|meta-externalfetcher|Bytespider|GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|PerplexityBot|Applebot|YandexBot|DuckDuckBot|Baiduspider|AhrefsBot|SemrushBot|MJ12bot|DotBot|PetalBot|GTmetrix|Pingdom/i.test(navigator.userAgent||"");if(!mine&&!bot)return;
var real=window.fetch&&window.fetch.bind(window);if(!real)return;
var sending=false;function mark(){if(sending)return;try{var b=window.OMAN_DATA&&window.OMAN_DATA.meta&&window.OMAN_DATA.meta.backend,id=localStorage.getItem("oman_device_id");
if(!mine||bot||!b||!b.url||!b.anonKey||!id||localStorage.getItem("oman_internal_sent")===id)return;sending=true;
real(b.url.replace(/\/+$/,"")+"/rest/v1/events",{method:"POST",keepalive:true,headers:{apikey:b.anonKey,Authorization:"Bearer "+b.anonKey,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({event:"internal",props:{via:"me=on"},device_id:id})}).then(function(r){if(r.ok)localStorage.setItem("oman_internal_sent",id);sending=false}).catch(function(){sending=false})}catch(e){sending=false}}
window.fetch=function(input,init){try{var u=typeof input==="string"?input:(input&&input.url)||"",m=(init&&init.method)||(input&&input.method)||"GET";
if(/\/rest\/v1\/events(\?|$)/.test(u)&&String(m).toUpperCase()==="POST"){setTimeout(mark,0);return Promise.resolve(new Response(null,{status:201}))}}catch(e){}return real(input,init)};
setTimeout(mark,1500)})();
/* SIGN-IN LINKS (2 Dec 2026): a sign-in email lands on '#access_token=...&refresh_token=...';
   that hash is never recorded (view tab, session_start land, error where read it as empty). */
window.Analytics=(()=>{const t=window.OMAN_DATA&&window.OMAN_DATA.meta.backend||{},e=!(!t.url||!t.anonKey);function n(){const t="oman_device_id";if(n._id){try{localStorage.getItem(t)!==n._id&&(localStorage.setItem(t,n._id),document.cookie=t+"="+n._id+";path=/;max-age=34560000;samesite=lax"+("https:"===location.protocol?";secure":""))}catch{}return n._id}return n._id=n0()}function n0(){const t="oman_device_id";try{let e=localStorage.getItem(t)||(()=>{const e=("; "+document.cookie).match("; "+t+"=([^;]+)");return e?e[1]:null})();return e||(e=window.crypto&&crypto.randomUUID?crypto.randomUUID():"d-"+Math.random().toString(36).slice(2)+Date.now().toString(36)),localStorage.setItem(t,e),(e=>{try{document.cookie=t+"="+e+";path=/;max-age=34560000;samesite=lax"+("https:"===location.protocol?";secure":"")}catch{}})(e),e}catch{return n._mem||(n._mem="d-"+Math.random().toString(36).slice(2)+Date.now().toString(36)),n._mem}}function r(){const t=window.Unlock||("undefined"!=typeof Unlock?Unlock:null),e={email:null,grants:null};try{e.email=t&&t.email&&t.email()||null}catch{}try{e.grants=t&&t.grants&&t.grants()||null}catch{}return e}function o(e,n){return fetch(t.url.replace(/\/+$/,"")+"/rest/v1/"+e,{method:"POST",keepalive:!0,headers:{apikey:t.anonKey,Authorization:"Bearer "+t.anonKey,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify(n)})}function i(t,i){if(e)try{const e=r();o("events",{event:t,props:Object.assign({sid:a},i||{}),device_id:n(),email:e.email,grants:e.grants}).catch(()=>{})}catch{}}function s(){const t={w:0,dpr:1,k:"phone",os:"",br:"",tz:"",lang:"",app:""};try{t.w=screen.width||0,t.dpr=Math.round(10*(devicePixelRatio||1))/10;const e=matchMedia("(pointer: coarse)").matches;t.k=!e&&t.w>=900?"desktop":t.w>=700?"tablet":"phone";const n=navigator.userAgent||"";t.os=/iPhone|iPad|iPod/.test(n)?"iOS":/Android/.test(n)?"Android":/Mac OS X/.test(n)?"macOS":/Windows/.test(n)?"Windows":/Linux/.test(n)?"Linux":"other",t.br=/EdgA?\//.test(n)?"Edge":/OPR\//.test(n)?"Opera":/SamsungBrowser/.test(n)?"Samsung":/Firefox\//.test(n)?"Firefox":/CriOS|Chrome\//.test(n)?"Chrome":/Safari\//.test(n)?"Safari":"other",t.tz=Intl.DateTimeFormat().resolvedOptions().timeZone||"",t.lang=(navigator.language||"").slice(0,10),t.app=/Instagram/.test(n)?"instagram":/FBAN|FBAV|FB_IAB|FBIOS/.test(n)?"facebook":/musical_ly|BytedanceWebview|TikTok/i.test(n)?"tiktok":/Snapchat/.test(n)?"snapchat":/LinkedInApp/.test(n)?"linkedin":/WhatsApp/.test(n)?"whatsapp":/ Line\//.test(n)?"line":/GSA\//.test(n)?"google-app":""}catch{}return t}const a=window.crypto&&crypto.randomUUID?crypto.randomUUID().slice(0,8):Math.random().toString(36).slice(2,10);let c=0,l=0,d=Date.now(),u=0,m=Date.now();function g(){c<5e3||i("session",{sid:a,ms:c,spots:l,wall:Date.now()-m})}if(["pointerdown","keydown","scroll","touchstart","click"].forEach(t=>window.addEventListener(t,()=>{d=Date.now()},{passive:!0})),e){const t=()=>i("view",{tab:(/(^|[#&?])(access_token|refresh_token|provider_token|token_hash|code|error_description|error_code)=|type=(recovery|magiclink|signup|invite|email_change)/.test(location.hash)?"":location.hash).replace("#/","")||(location.pathname.match(/^\/(s|p|info)\/([\w-]+)\.html/)||[]).slice(1,3).join("/")||"wadis"});window.addEventListener("hashchange",t),t(),i("session_start",Object.assign({sid:a,ref:(document.referrer||"").slice(0,120),land:(location.pathname+(/(^|[#&?])(access_token|refresh_token|provider_token|token_hash|code|error_description|error_code)=|type=(recovery|magiclink|signup|invite|email_change)/.test(location.hash)?"":location.hash)).slice(0,80)},s(),function(){const t="oman_campaign";try{const e=sessionStorage.getItem(t);if(e)return JSON.parse(e)}catch{}const e={};try{const t=new URLSearchParams(location.search),n=t.get("r")||t.get("ref")||t.get("utm_campaign");n&&(e.camp=String(n).slice(0,40));const r=t.get("utm_source")||t.get("src");r&&(e.src=String(r).slice(0,40));const o=t.get("utm_medium");o&&(e.med=String(o).slice(0,40)),/^\/(s|p)\//.test(location.pathname)&&(e.via="page")}catch{}try{sessionStorage.setItem(t,JSON.stringify(e))}catch{}return e}())),setInterval(function(){"visible"===document.visibilityState&&Date.now()-d<6e4&&(c+=15e3),++u%4==0&&g()},15e3),document.addEventListener("visibilitychange",()=>{"hidden"===document.visibilityState?g():d=Date.now()}),window.addEventListener("pagehide",g);let e=0;const n=(t,n,r)=>{e++>=3||i("error",{msg:String(t||"").slice(0,200),src:String(n||"").split("/").pop().slice(0,60),line:r||0,where:(/(^|[#&?])(access_token|refresh_token|provider_token|token_hash|code|error_description|error_code)=|type=(recovery|magiclink|signup|invite|email_change)/.test(location.hash)?"":location.hash).slice(0,40)})};window.addEventListener("error",t=>{n(t.message,t.filename,t.lineno)}),window.addEventListener("unhandledrejection",t=>{n(t.reason&&(t.reason.message||t.reason)||"promise rejected","",0)}),document.addEventListener("click",t=>{try{if(!t.target||!t.target.closest)return;const e=t.target.closest(".btn-buy");if(e)return i("buy_click",{href:e.getAttribute("href")||"",text:(e.textContent||"").trim()});const n=t.target.closest(".affbtn");if(n)return i("aff_click",{href:n.getAttribute("href")||"",spot:n.dataset&&n.dataset.spot||null});const r=t.target.closest(".instabtn");if(r)return i("insta_click",{href:r.getAttribute("href")||"",spot:r.dataset&&r.dataset.spot||null});const o=t.target.closest(".dock-go");o&&!o.classList.contains("dock-go-off")&&i("maps_click",{spot:o.dataset&&o.dataset.spot||null})}catch{}},!0)}return{track:i,subscribe:function(t,r){if(!e)return Promise.resolve({ok:!1,error:"No backend configured."});if(!(t=String(t||"").trim().toLowerCase())||t.indexOf("@")<1)return Promise.resolve({ok:!1,error:"Enter a valid email."});const i={email:t,device_id:n()},s=Object.assign({},i);r&&(r.trip_month&&(s.trip_month=String(r.trip_month).slice(0,20)),r.trip_days&&(s.trip_days=String(r.trip_days).slice(0,20)),r.source&&(s.source=String(r.source).slice(0,40)));const a=t=>t.ok||409===t.status?{ok:!0}:{ok:!1,error:"Couldn't subscribe ("+t.status+"). Try again later."},c=()=>o("subscribers",i).then(a);return s===i||Object.keys(s).length===Object.keys(i).length?c().catch(()=>({ok:!1,error:"Couldn't reach the server. Check your connection."})):o("subscribers",s).then(t=>400===t.status||404===t.status?c():a(t)).catch(()=>c().catch(()=>({ok:!1,error:"Couldn't reach the server. Check your connection."})))},review:function(t,i){if(!e)return Promise.resolve({ok:!1,error:"No backend configured."});i=i||{};const s=Math.min(5,Math.max(0,parseInt(i.stars,10)||0))||null;return o("reviews",{spot:t||null,stars:s,verdict:s?s>=4?"up":s<=2?"down":null:null,name:String(i.name||"").trim().slice(0,60)||null,tip:String(i.tip||"").trim().slice(0,500)||null,device_id:n(),email:r().email}).then(t=>({ok:t.ok})).catch(()=>({ok:!1}))},book:function(t){return e?(t=t||{},o("bookings",{name:String(t.name||"").trim().slice(0,80)||null,contact:String(t.contact||"").trim().slice(0,120)||null,dates:String(t.dates||"").trim().slice(0,80)||null,group_size:String(t.group||"").trim().slice(0,40)||null,note:String(t.note||"").trim().slice(0,1e3)||null,device_id:n(),email:r().email}).then(t=>({ok:t.ok})).catch(()=>({ok:!1}))):Promise.resolve({ok:!1,error:"No backend configured."})},enabled:e,deviceId:n,countSpot:function(){l++},context:s,sid:a}})();

/* SCROLL DEPTH (2 Dec 2026): how far down a place people read.
   It only READS the page: one passive scroll listener (capture phase, so it hears the
   place panel #sheet scrolling) and at most one measurement per screen frame. Nothing
   on screen changes and no extra event is sent: when the app sends "spot_time" for a
   place (panel closed, another place opened, tab hidden), these ride along:
     depth   0-100, how much of the panel had been on screen at the furthest point
     reached the furthest block of .sheet-inner that came into view, by its first class:
             lede (intro), instarow (reel), gonogo (safety), specs (key facts),
             drawer (Getting there), guidebox (Go with a guide), launchbox (the
             "Want to do this with a guide?" pitch), verifynote, ratebox (the end)
     fits    1 = the whole place fitted on one screen (depth then says nothing)
     guide   1 = a guide box (guidebox / launchbox) came into view */
(function () {
  var A = window.Analytics;
  if (!A || !A.track || !A.enabled) return;
  var cur = null, prev = null, queued = false;
  var GUIDE = /^(guidebox|launchbox)$/;
  function measure() {
    queued = false;
    var o = cur;
    if (!o) return;
    try {
      var sh = document.getElementById("sheet");
      if (!sh || sh.hidden || !sh.clientHeight) return;
      var H = sh.scrollHeight, h = sh.clientHeight;
      if (H <= h + 8) o.fits = 1;
      var d = Math.min(100, Math.round((sh.scrollTop + h) / H * 100));
      if (d > o.depth) o.depth = d;
      var inner = sh.querySelector(".sheet-inner");
      if (!inner) return;
      var bottom = sh.getBoundingClientRect().bottom - 40, kids = inner.children;
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i], name = k.classList[0] || k.tagName.toLowerCase();
        if (name === "dockbar" || !k.offsetHeight) continue;
        if (k.getBoundingClientRect().top < bottom) {
          if (i > o.idx) { o.idx = i; o.reached = name; }
          if (GUIDE.test(name)) o.guide = 1;
        }
      }
    } catch (e) {}
  }
  function later() { if (!queued) { queued = true; requestAnimationFrame(measure); } }
  document.addEventListener("scroll", function (e) {
    if (cur && e.target && e.target.id === "sheet") later();
  }, { capture: true, passive: true });
  var track = A.track;
  A.track = function (ev, p) {
    try {
      if (ev === "spot" && p && p.id) {
        // the app sends "spot" for the new place BEFORE "spot_time" for the old one
        if (cur) prev = cur;
        cur = { id: p.id, depth: 0, idx: -1, reached: "", fits: 0, guide: 0 };
        requestAnimationFrame(function () { requestAnimationFrame(measure); });
        setTimeout(measure, 700);
      } else if (ev === "spot_time" && p && p.id) {
        var o = cur && cur.id === p.id ? cur : prev && prev.id === p.id ? prev : null;
        if (o) {
          if (o === cur) { measure(); cur = null; } else prev = null;
          var q = {};
          for (var key in p) q[key] = p[key];
          q.depth = o.depth;
          if (o.reached) q.reached = o.reached;
          if (o.fits) q.fits = 1;
          if (o.guide) q.guide = 1;
          return track.call(this, ev, q);
        }
      }
    } catch (e) {}
    return track.apply(this, arguments);
  };
})();
