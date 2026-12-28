/* INFO POP-UPS
   Tapping an Info-tab item ("Do I need a visa?", "Drones", "1 OMR"...) opens it
   as a pop-up over the screen, the same panel a place opens in on Explore,
   instead of unfolding underneath. Each item also has its own address,
   /info/<slug>.html, a real page (tools/build_info_pages.py) that opens the app
   on the Info tab with that pop-up showing.

   The content is exactly what the app already shows for the item: app.js still
   renders it into the section's .xp box as before; this file keeps that box
   off the page and shows it in the pop-up. Nothing in app.js changes. */
(function () {
  var style = document.createElement('style');
  style.textContent =
    '#view .isec .xp{display:none!important}' +                 /* the app still fills it; it shows in the pop-up */
    '.ipop .sheet-body{padding:58px 18px 34px}' +
    '.ipop .xp{display:block!important;margin:0;animation:none}' +
    '.ipop .xp.ipop-sos{border-color:#f2c4bf;background:#fdf3f2}' +
    /* laptops: a short card glued to the bottom edge looked cut off, so it
       floats in the middle of the screen instead (phones keep the bottom sheet) */
    '@media(min-width:760px){.sheet.ipop{top:50%;bottom:auto;transform:translate(-50%,-50%);' +
    'border-radius:22px;max-height:80vh;animation:ipopIn .22s cubic-bezier(.2,.8,.2,1)}' +
    '.ipop .sheet-body{padding-bottom:22px}}' +
    '@keyframes ipopIn{from{opacity:0;transform:translate(-50%,-44%)}to{opacity:1;transform:translate(-50%,-50%)}}';
  document.head.appendChild(style);

  var bd = document.createElement('div');
  bd.className = 'sheet-backdrop'; bd.hidden = true;
  var panel = document.createElement('section');
  panel.className = 'sheet ipop'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true');
  panel.innerHTML = '<button class="sheet-close" aria-label="Close">✕</button><div class="sheet-body"></div>';
  document.body.appendChild(bd); document.body.appendChild(panel);
  var body = panel.querySelector('.sheet-body');

  var open = null, busy = false;
  function slug(t) {
    return String(t).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  /* the Arabic site swaps the title's words; js/ar.js keeps the English in data-en so the address stays the same */
  function title(xp) { var s = xp.querySelector('strong'); return s ? (s.getAttribute('data-en') || s.textContent).trim() : ''; }
  function boxOf(row) { return row.closest('.isec').querySelector('.xp'); }

  function show(row, push) {
    var xp = boxOf(row);
    if (!xp || xp.hidden || !xp.innerHTML.trim()) return;
    var sos = row.closest('.isec').classList.contains('isec-sos');
    body.innerHTML = '<div class="xp' + (sos ? ' ipop-sos' : '') + '">' + xp.innerHTML + '</div>';
    panel.hidden = false; bd.hidden = false; panel.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    open = { row: row, slug: slug(title(xp)) };
    if (push) history.pushState({ ipop: open.slug }, '', (location.pathname.indexOf('/ar/') === 0 ? '/ar' : '') + '/info/' + open.slug + '.html' + location.hash);
  }
  function collapse() {  // put the app's own state back (its item is closed again)
    if (open && open.row.classList.contains('on')) { busy = true; open.row.click(); busy = false; }
  }
  function hide(how) {
    if (!open) return;
    collapse();
    panel.hidden = true; bd.hidden = true; document.body.style.overflow = '';
    var pushed = history.state && history.state.ipop;
    open = null;
    if (how === 'ui') { if (pushed) history.back(); else history.replaceState(null, '', '#/info'); }
  }

  // After the app has handled the tap (it fills .xp), show what it rendered.
  document.addEventListener('click', function (e) {
    if (busy) return;
    var row = e.target.closest && e.target.closest('#view .isec [data-xi]');
    if (!row) return;
    setTimeout(function () { if (!busy) show(row, true); }, 0);
  });
  panel.querySelector('.sheet-close').onclick = function () { hide('ui'); };
  bd.onclick = function () { hide('ui'); };
  addEventListener('keydown', function (e) { if (open && e.key === 'Escape') hide('ui'); });

  // Find an item by its address: open each row invisibly until the title matches.
  function openBySlug(s, push) {
    var rows = document.querySelectorAll('#view .isec [data-xi]');
    for (var i = 0; i < rows.length; i++) {
      busy = true; rows[i].click(); busy = false;
      var xp = boxOf(rows[i]);
      if (xp && !xp.hidden && slug(title(xp)) === s) { show(rows[i], push); return true; }
      if (rows[i].classList.contains('on')) { busy = true; rows[i].click(); busy = false; }
    }
    return false;
  }
  addEventListener('popstate', function () {
    var s = history.state && history.state.ipop;
    if (open && !s) hide('pop');
    else if (s && !open) openBySlug(s, false);
  });

  // Landing on /info/<slug>.html: wait for the Info tab, then open that item.
  var m = /^(?:\/ar)?\/info\/([a-z0-9-]+)\.html$/.exec(location.pathname);  // the Arabic twins live at /ar/info/
  if (m) {
    var tries = 0, t = setInterval(function () {
      if (document.querySelector('#view .isec [data-xi]') || ++tries > 100) {
        clearInterval(t);
        // the app has decided on its welcome screen by now: undo the one-visit skip
        if (window.__welcomeTemp) { try { localStorage.removeItem('oman_welcomed'); } catch (e) {} }
        if (!openBySlug(m[1], false)) history.replaceState(null, '', '#/info');
      }
    }, 50);
  }
})();

/* TRIP ADDRESSES (2 Dec 2026)
   Every Experience card (the Experiences tab, and the trip chips on places) has its own page,
   /experiences/<id>.html and /ar/experiences/<id>.html (tools/build_trip_pages.py), which opens
   the app with that card showing. Opening a card puts that address in the bar, so a copied or
   shared link opens the same card. Back, or closing the card, takes the address off again, the
   same as the Info pop-ups above. app.js opens and closes the cards; this only watches them. */
(function () {
  var AR = location.pathname.indexOf('/ar/') === 0, IDS = {};
  ((window.OMAN_DATA || {}).trips || []).forEach(function (t) { IDS[t.id] = 1; });
  var asked = window.__tripPage || null, shown = null;
  // the card a tap asked for (the "Anything else?" card carries no id inside it)
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('[data-trip]');
    if (c && !c.closest('.tr-pop')) asked = c.getAttribute('data-trip');
  }, true);
  /* 27 Dec 2026: booking buttons carry the page's real address so Google can follow them. A plain tap stays in the app. */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="/experiences/"]');
    if (!a || a.closest('.site-foot,.seo-static')) return;
    var card = a.matches('.tr-card,.tr-chip');                    // these open their card themselves (app.js)
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { if (card) e.stopPropagation(); return; }   // new tab: only that
    if (card) { e.preventDefault(); return; }
    var m = /^(?:\/ar)?\/experiences\/([\w-]+)\.html$/.exec(a.getAttribute('href') || '');
    if (!m || !IDS[m[1]]) return;
    e.preventDefault();
    var h = '#/plan?trip=' + m[1];
    location.hash = h;
    history.replaceState(null, '', h);
  }, true);
  function idOf(pop) {
    var x = pop.querySelector('[data-trip],[data-tid]');
    return (x && (x.getAttribute('data-trip') || x.getAttribute('data-tid'))) || asked;
  }
  function ours() { return history.state && history.state.trip; }
  new MutationObserver(function () {
    var pop = document.querySelector('.tr-pop');
    if (pop && !pop.__addr) {                                    // a card has just opened
      pop.__addr = 1;
      var id = idOf(pop); asked = null;
      if (!id || !IDS[id]) return;
      var u = (AR ? '/ar' : '') + '/experiences/' + id + '.html' + location.hash;
      try { if (ours()) history.replaceState({ trip: id }, '', u); else history.pushState({ trip: id }, '', u); } catch (e) {}
      shown = id;
    } else if (!pop && shown) {                                  // the card has closed (X, swipe, Esc, background)
      shown = null;
      if (ours()) history.back();
    }
  }).observe(document.body, { childList: true });
  addEventListener('popstate', function () {
    var pop = document.querySelector('.tr-pop');
    if (pop && shown && !ours()) { shown = null; if (pop.__close) pop.__close(); }       // Back closes the card
    else if (!pop && ours()) history.replaceState(null, '', location.hash || '#/plan');  // back onto a closed card's address
  });
})();
