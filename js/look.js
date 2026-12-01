/* look.js — the few layout moves a stylesheet cannot do on its own (Look v1).
 *
 * The app (app.js) builds the Explore page like this:
 *     title + intro line / search box / [Filter button][List|Map] / hidden panel
 * and the kinds of place (Wadis, Beaches...) sit inside the hidden panel.
 *
 * This file rearranges what the app has just drawn, without touching app.js:
 *   1. marks the Explore heading so the stylesheet can hide the title + intro
 *   2. puts the Filter button INSIDE the search box (round button, right end)
 *   3. lifts the kinds of place out of the panel into an always-visible row
 *      of pills under the search, next to List | Map
 * The buttons keep their own click handlers: they are moved, not rebuilt.
 */
(function () {
  "use strict";
  if (window.ExLook) return;

  /* Place cards (they carry a "kind" chip: Wadi, Beach...) get their own slim
     layout. Itinerary cards use the same .card class but must stay as they
     are, so the stylesheet needs a way to tell them apart. */
  function markCards() {
    var cards = document.querySelectorAll(".card:not(.lk-seen)");
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      card.classList.add("lk-seen");
      var overlay = card.querySelector(".card-overlay");
      if (!overlay || !overlay.querySelector(".chip-type")) continue;
      card.classList.add("lk-place");

      /* The location leaves the row of pills above the name and joins the
         facts line under it:   Moderate · Half day · East coast
         The pills keep the kind (Wadi) and Reel. */
      var region = overlay.querySelector(".card-kicker .chip-region");
      if (!region) continue;
      var line = overlay.querySelector(".statline");
      if (!line) {
        line = document.createElement("p");
        line.className = "statline on-photo";
        overlay.appendChild(line);
      } else {
        var sep = document.createElement("span");
        sep.className = "sl-sep";
        sep.textContent = "·";
        line.appendChild(sep);
      }
      line.appendChild(region);
    }
  }

  function arrange() {
    markCards();
    var vp = document.querySelector(".cat-head > .cat-vp");
    if (vp && !vp.parentNode.classList.contains("lk-explore")) {
      vp.parentNode.classList.add("lk-explore");
    }

    var wrap = document.querySelector(".filterwrap:not(.lk-done)");
    if (!wrap) return;
    var bar = wrap.querySelector(".filterbar");
    var panel = wrap.querySelector(".filterpanel");
    var btn = bar && bar.querySelector(".filterbtn");
    var search = document.querySelector(".searchcue");
    if (!bar || !btn) return;
    wrap.classList.add("lk-done");

    /* kinds of place: out of the panel, into the row */
    var chip = panel && panel.querySelector(".fp-row .fchip");
    if (chip) {
      var row = chip.parentNode, sec = row.parentNode;
      row.classList.add("lk-cats");
      bar.insertBefore(row, bar.firstChild);
      if (sec && sec.parentNode) sec.parentNode.removeChild(sec);
    }

    /* the Filter button: into the search box, if there is anything left to filter by */
    var more = panel && panel.querySelector(".fp-sec");
    if (!more) {
      btn.style.display = "none";
    } else if (search) {
      btn.setAttribute("aria-label", "More filters");
      search.appendChild(btn);
      search.classList.add("lk-hasfilter");
    }
  }

  var obs = new MutationObserver(arrange);
  function start() {
    arrange();
    obs.observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);

  window.ExLook = { arrange: arrange };
})();

/* ── "العربية" button (1 Dec 2026): on every English page, next to Sign in, to the same page in Arabic.
      The Arabic pages make their own "English" button (js/ar.js), so this does nothing there. ── */
(function () {
  if (document.documentElement.lang === "ar") return;
  function arHref() {                                    /* the Arabic twin of the page you are on */
    var h = location.hash || "", p = location.pathname, m;
    if ((m = /^\/experiences\/([\w-]*(?:\.html)?)$/.exec(p))) return "/ar/experiences/" + m[1];   /* an open Experience card */
    if ((m = /^\/s\/([\w-]+)\.html$/.exec(p)) || (m = /^#\/s\/([\w-]+)/.exec(h))) return "/ar/s/" + m[1] + ".html";
    if ((m = /^\/(info|places)\/([\w-]*(?:\.html)?)$/.exec(p))) return "/ar/" + m[1] + "/" + m[2];
    return "/ar/" + h;
  }
  function add() {
    var box = document.querySelector(".topbar-actions");
    if (!box || box.querySelector(".lang-pill")) return !!box;
    var a = document.createElement("a");
    a.className = "pill pill-ghost lang-pill"; a.lang = "ar"; a.dir = "rtl"; a.textContent = "العربية"; a.href = arHref();
    a.style.textDecoration = "none";
    a.addEventListener("click", function () {
      a.href = arHref();
      try { localStorage.setItem("oman_lang", "ar"); } catch (e) {}
      try { window.Analytics && Analytics.track("lang_switch", { to: "ar" }); } catch (e) {}
    });
    box.insertBefore(a, box.firstChild);
    addEventListener("hashchange", function () { a.href = arHref(); });
    return true;
  }
  /* narrow phones: a slimmer button so "Exploring Oman" still fits in full */
  var st = document.createElement("style");
  st.textContent = "@media(max-width:420px){.topbar-actions .lang-pill{padding-left:8px!important;padding-right:8px!important;font-size:12.5px}}"
    + "@media(max-width:400px){.topbar-actions{gap:5px!important}.topbar-actions .pill{padding-left:9px!important;padding-right:9px!important}}";
  document.head.appendChild(st);
  function start() { if (!add()) { var n = 0, t = setInterval(function () { if (add() || ++n > 40) clearInterval(t); }, 250); } }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
