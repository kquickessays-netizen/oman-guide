/* =============================================================================
   ACCOUNTS — sign in, so saves / been-there / reviews follow the person,
   not the phone.
   -----------------------------------------------------------------------------
   Built on the SAME Supabase project as analytics (meta.backend in
   content.js). If that config is empty, this whole file is a no-op: no
   button, no requests, no errors — exactly the analytics.js contract.

   What signing in adds, and the ONLY things it adds:
     · oman_saved / oman_been sync to user_saves / user_visits, so a new
       phone (or a cleared browser) gets them back.
     · reviews posted while signed in carry the account, so Hussain can
       credit the author and reply.
     · Supabase sends the emails automatically: the confirm-your-address
       mail on signup, magic links, password resets. No email code here.

   Sign-in methods: Google, email + password (with confirmation email),
   and a passwordless magic link. Setup: delivery/ACCOUNTS-SETUP.md.

   OFFLINE-FIRST, like everything else in the app. localStorage stays the
   source of truth the UI reads; the account is a mirror of it. Toggles made
   offline are queued (oman_acct_queue) and flushed when the network returns.
   The supabase-js library (~50KB) is loaded from CDN only when there is a
   session to restore or the reader opens the account panel — a reader who
   never signs in never downloads it.
   ========================================================================== */

window.Account = (() => {

  const cfg = (window.OMAN_DATA && window.OMAN_DATA.meta.backend) || {};
  const enabled = !!(cfg.url && cfg.anonKey);
  const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";

  let sb = null;          // the supabase client, once the lib is loaded
  let me = null;          // the signed-in user (supabase user object) or null
  let libLoading = null;  // in-flight lib load, so two callers share one fetch

  /* THE ROUTER EATS AUTH REDIRECTS — catch the fragment FIRST.
     Confirmation, magic-link and password-reset emails land back here with
     the session in the URL hash (#access_token=…&type=recovery). But this
     app routes BY hash, and app.js rewrites it to "#/wadis" within
     milliseconds of loading — long before the (CDN-loaded) auth library
     gets to read it. So the tokens are grabbed HERE, at parse time, which
     the script order guarantees runs before app.js exists. Stashed in
     sessionStorage too, in case anything reloads the page mid-dance. */
  const AUTH_FRAG = (() => {
    const h = location.hash || "";
    if (/access_token=|type=recovery|error_description=/.test(h)) {
      try { sessionStorage.setItem("oman_auth_frag", h); } catch {}
      return h;
    }
    try { return sessionStorage.getItem("oman_auth_frag") || ""; } catch { return ""; }
  })();
  const clearFrag = () => { try { sessionStorage.removeItem("oman_auth_frag"); } catch {} };
  // Consumed exactly once. init() re-runs whenever the panel opens, and the
  // recovery panel itself calls init() — processing the fragment on every
  // pass made init→openModal→init chase its own tail forever.
  let fragPending = AUTH_FRAG;

  /* EMAIL LINKS ON OUR OWN ADDRESS. Supabase's stock link is
     bfneutpsjyfqferkublh.supabase.co/auth/v1/verify?…, a stranger's address
     in a "confirm your email" mail. The dashboard templates now build
     exploresoman.com/?token_hash=…&type=… instead (delivery/ACCOUNTS-SETUP.md
     §4), and this page trades the hash for a session with verifyOtp().
     Bonus: a mail scanner that pre-opens links no longer burns the token,
     since only this script spends it. Taken at parse time like the
     fragment, wiped from the address bar at once so a reload, bookmark or
     shared URL never carries it, and stashed for a reload mid-way. */
  const LINK_TYPES = ["email", "signup", "magiclink", "recovery", "invite", "email_change"];
  const EMAIL_LINK = (() => {
    try {
      const q = new URLSearchParams(location.search);
      const th = q.get("token_hash");
      if (th) {
        const t = q.get("type");
        const link = { token_hash: th, type: LINK_TYPES.indexOf(t) >= 0 ? t : "email" };
        q.delete("token_hash"); q.delete("type");
        const rest = q.toString();
        history.replaceState(history.state, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
        sessionStorage.setItem("oman_auth_link", JSON.stringify(link));
        return link;
      }
      return JSON.parse(sessionStorage.getItem("oman_auth_link") || "null");
    } catch { return null; }
  })();
  const clearLink = () => { try { sessionStorage.removeItem("oman_auth_link"); } catch {} };
  let linkPending = EMAIL_LINK;   // spent once, like fragPending

  const $id = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g,
    c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

  /* ------------------------------------------------------------ local lists
     Read/write the SAME keys app.js's Store uses. Account never invents its
     own copy of the data; it mirrors the phone's lists to the server. */
  const readList = k => { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch { return []; } };
  const writeList = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  /* ------------------------------------------------------- the offline queue
     A toggle while signed in but offline must not be lost. Each push that
     fails lands here; the queue is flushed on boot, on login and whenever
     the browser says it is back online. Last entry per (kind,id) wins. */
  const QKEY = "oman_acct_queue";
  const qRead = () => { try { return JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch { return []; } };
  const qWrite = v => { try { localStorage.setItem(QKEY, JSON.stringify(v)); } catch {} };
  const qAdd = (kind, id, on) => {
    const q = qRead().filter(x => !(x.kind === kind && x.id === id));
    q.push({ kind, id, on });
    qWrite(q);
  };

  /* -------------------------------------------------------------- lib + client */
  function loadLib() {
    if (window.supabase) return Promise.resolve();
    if (libLoading) return libLoading;
    libLoading = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = LIB; s.async = true;
      s.onload = () => res();
      s.onerror = () => { libLoading = null; rej(new Error("offline")); };
      document.head.appendChild(s);
    });
    return libLoading;
  }

  function client() {
    if (sb) return sb;
    sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    sb.auth.onAuthStateChange((event, session) => {
      const was = !!me;
      me = (session && session.user) || null;
      paintButton();
      if (event === "SIGNED_IN" && !was && me) afterLogin();
      if (event === "PASSWORD_RECOVERY") openModal("recover");
      if (event === "SIGNED_OUT") { me = null; paintButton(); }
      settled = true; tell();
    });
    return sb;
  }

  /* "Where are you from?" on sign-up: every country, A to Z, as a real
     dropdown. It was a free-text box with 51 suggestions, which let
     anything through and made the profiles table hard to count by
     country. Names match the old suggestions, so older profiles still
     line up. */
  const COUNTRIES = [
    "Afghanistan","Albania","Algeria","Andorra","Angola","Antigua and Barbuda","Argentina",
    "Armenia","Australia","Austria","Azerbaijan","Bahamas","Bahrain","Bangladesh","Barbados",
    "Belarus","Belgium","Belize","Benin","Bhutan","Bolivia","Bosnia and Herzegovina","Botswana",
    "Brazil","Brunei","Bulgaria","Burkina Faso","Burundi","Cambodia","Cameroon","Canada",
    "Cape Verde","Central African Republic","Chad","Chile","China","Colombia","Comoros","Congo",
    "Costa Rica","Côte d'Ivoire","Croatia","Cuba","Cyprus","Czechia","Denmark","Djibouti",
    "Dominica","Dominican Republic","DR Congo","Ecuador","Egypt","El Salvador",
    "Equatorial Guinea","Eritrea","Estonia","Eswatini","Ethiopia","Fiji","Finland","France",
    "Gabon","Gambia","Georgia","Germany","Ghana","Greece","Grenada","Guatemala","Guinea",
    "Guinea-Bissau","Guyana","Haiti","Honduras","Hong Kong","Hungary","Iceland","India",
    "Indonesia","Iran","Iraq","Ireland","Israel","Italy","Jamaica","Japan","Jordan","Kazakhstan",
    "Kenya","Kiribati","Kosovo","Kuwait","Kyrgyzstan","Laos","Latvia","Lebanon","Lesotho",
    "Liberia","Libya","Liechtenstein","Lithuania","Luxembourg","Madagascar","Malawi","Malaysia",
    "Maldives","Mali","Malta","Marshall Islands","Mauritania","Mauritius","Mexico","Micronesia",
    "Moldova","Monaco","Mongolia","Montenegro","Morocco","Mozambique","Myanmar","Namibia",
    "Nauru","Nepal","Netherlands","New Zealand","Nicaragua","Niger","Nigeria","North Korea",
    "North Macedonia","Norway","Oman","Pakistan","Palau","Palestine","Panama","Papua New Guinea",
    "Paraguay","Peru","Philippines","Poland","Portugal","Qatar","Romania","Russia","Rwanda",
    "Saint Kitts and Nevis","Saint Lucia","Saint Vincent and the Grenadines","Samoa",
    "San Marino","São Tomé and Príncipe","Saudi Arabia","Senegal","Serbia","Seychelles",
    "Sierra Leone","Singapore","Slovakia","Slovenia","Solomon Islands","Somalia","South Africa",
    "South Korea","South Sudan","Spain","Sri Lanka","Sudan","Suriname","Sweden","Switzerland",
    "Syria","Taiwan","Tajikistan","Tanzania","Thailand","Timor-Leste","Togo","Tonga",
    "Trinidad and Tobago","Tunisia","Turkey","Turkmenistan","Tuvalu","Uganda","Ukraine",
    "United Arab Emirates","United Kingdom","United States","Uruguay","Uzbekistan","Vanuatu",
    "Vatican City","Venezuela","Vietnam","Yemen","Zambia","Zimbabwe"
  ];

  /* Is Google switched on in the Supabase dashboard? While it is off,
     signInWithOAuth sends the reader to a bare JSON error page ("provider is
     not enabled"), so the button stays hidden until the project says yes,
     and appears by itself the day the provider is enabled. Asked once per
     visit; a failed fetch (offline) is not cached, so it asks again. */
  let googleOn = null;
  function googleEnabled() {
    return googleOn || (googleOn =
      fetch(cfg.url + "/auth/v1/settings", { headers: { apikey: cfg.anonKey } })
        .then(r => r.ok ? r.json() : {})
        .then(s => !!(s.external && s.external.google))
        .catch(() => { googleOn = null; return false; }));
  }

  /* Google's OWN button (Google Identity Services), not the redirect.
     The redirect goes through Supabase's callback, so Google's page said
     "to continue to bfneutpsjyfqferkublh.supabase.co", which looks like a
     stranger's site. GIS signs in through a popup over THIS page, so
     Google names exploresoman.com, and hands back an ID token that
     Supabase takes via signInWithIdToken. The script loads only when the
     sign-in panel opens.
     The token is tied to a nonce: Google gets its SHA-256, Supabase the raw
     value and checks they match, so a token minted for another site can't
     be replayed here. Fresh nonce after every sign-in. If the script can't
     load, the panel falls back to the redirect button. */
  const GIS = "https://accounts.google.com/gsi/client?hl=en";   // English, like the guide
  let gisReady = null;   // load + initialize, shared by every panel render
  function gisInit() {
    if (gisReady) return gisReady;
    gisReady = new Promise((res, rej) => {
      if (window.google && google.accounts && google.accounts.id) return res();
      const s = document.createElement("script");
      s.src = GIS; s.async = true;
      s.onload = () => res();
      s.onerror = () => rej(new Error("offline"));
      document.head.appendChild(s);
    }).then(() => {
      const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
      return crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)).then(buf => {
        google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          nonce: [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join(""),
          callback: r => googleCredential(r.credential, raw)
        });
      });
    });
    gisReady.catch(() => { gisReady = null; });   // offline: try again next open
    return gisReady;
  }

  function googleCredential(token, raw) {
    gisReady = null;   // the next sign-in gets a fresh nonce
    client().auth.signInWithIdToken({ provider: "google", token: token, nonce: raw })
      .then(({ error }) => {
        if (error) return msg("err", "Google sign-in didn't go through: " + error.message);
        render("me");
      });
  }

  /* Supabase keeps its session under "sb-<ref>-auth-token". If one exists,
     the person signed in before: restore quietly on boot. If not, do
     nothing until they open the panel — no CDN fetch for the 95% who
     never sign in. The URL hash check catches the return leg of the
     confirmation / magic-link / Google redirects. */
  function storedToken() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (/^sb-.*-auth-token$/.test(k)) return true;
      }
    } catch {}
    return false;
  }
  function hasSession() {
    return storedToken() || !!AUTH_FRAG || !!EMAIL_LINK || /access_token=|refresh_token=|type=recovery|code=/.test(location.hash + location.search);
  }

  /* SIGNED IN, AS FAR AS THE PAGE CAN TELL RIGHT NOW (30 Nov 2026).
     The two free plans open for anyone signed in (app.js, leadOwned), and
     app.js draws the Itineraries cards before the auth library has even
     loaded. So until the library has answered, a stored session counts as
     signed in: a returning reader sees the plans open from the first paint.
     Whenever the answer changes (sign in, sign out, a stored session that
     turned out dead) the page is told once through "oman:auth" and redraws. */
  let settled = false;
  const signedIn = () => !!me || (!settled && storedToken());
  let told = signedIn();
  function tell() {
    const now = signedIn();
    if (now === told) return;
    told = now;
    window.dispatchEvent(new CustomEvent("oman:auth", { detail: now }));
  }

  function init() {
    return loadLib().then(() => {
      client();
      return sb.auth.getSession().then(({ data }) => {
        me = (data.session && data.session.user) || null;
        settled = true; tell();

        /* An email link on our own address (see EMAIL_LINK). verifyOtp
           signs the person in, and the auth listener does the rest: the
           "Signed in" toast, or the new-password panel for a reset link
           (Supabase reports that one as PASSWORD_RECOVERY). */
        const link = linkPending;
        if (link) {
          linkPending = null;
          clearLink();
          return sb.auth.verifyOtp(link)
            .then(({ error }) => error && Promise.reject(error))
            .catch(() => {
              if (me) return;   // tapped twice: the first tap already signed them in
              openModal();
              setTimeout(() => msg("err", "That link has expired or was already used. Tap \"Email me a sign-in link\" for a fresh one."), 400);
            })
            .then(paintButton);
        }

        /* The redirect leg: detectSessionInUrl usually misses because the
           router has already rewritten the hash, so replay the stashed
           fragment by hand. setSession() signs the person in with the
           tokens the email carried; type=recovery additionally opens the
           new-password panel — the step that used to silently never come. */
        const frag = fragPending;
        if (frag) {
          fragPending = null;
          const q = new URLSearchParams(frag.slice(frag.indexOf("access_token") >= 0
            ? frag.indexOf("access_token") : 1));
          const at = q.get("access_token"), rt = q.get("refresh_token");
          const finish = () => {
            paintButton();
            if (/type=recovery/.test(frag)) openModal("recover");
            const errd = q.get("error_description");
            if (errd) { openModal(); setTimeout(() => msg("err",
              errd.replace(/\+/g, " ") + " — request a fresh link."), 400); }
            clearFrag();
            // tidy the address bar if the tokens are still showing
            if (/access_token=|error_description=/.test(location.hash))
              history.replaceState(null, "", location.pathname + location.search);
          };
          if (!me && at && rt) {
            return sb.auth.setSession({ access_token: at, refresh_token: rt })
              .then(({ data: d2 }) => { me = (d2.session && d2.session.user) || me; })
              .catch(() => {})
              .then(finish);
          }
          finish();
          if (me) afterLogin(true);
          return;
        }

        paintButton();
        if (me) afterLogin(true);
      });
    }).catch(() => {});   // offline: the phone's lists still work, that's the design
  }

  /* ------------------------------------------------------------------- sync
     FIRST link of this browser to this account: UNION the phone's lists
     with the server's, so nothing anybody did on either side is lost.
     Every boot after that: the server is the truth (each local toggle also
     pushed), so pull-and-replace — that is what carries saves from the old
     phone to the new one. The queue is flushed first so an offline toggle
     beats a stale server row. */
  /* WHERE THEY SIGN IN FROM. One upsert per (account, device): type, OS,
     browser and time zone — the same context object analytics already
     collects, now tied to the account so the stats desk can answer "who is
     this person and what are they on". Fire-and-forget, like everything
     analytics-shaped. */
  function recordDevice() {
    if (!me || !sb || !window.Analytics) return;
    try {
      const c = (Analytics.context && Analytics.context()) || {};
      client().from("user_devices").upsert({
        user_id: me.id,
        device_id: (Analytics.deviceId && Analytics.deviceId()) || "unknown",
        tz: c.tz || null, os: c.os || null, browser: c.br || null,
        kind: c.k || null, lang: c.lang || null,
        last_seen: new Date().toISOString()
      }, { onConflict: "user_id,device_id" }).then(() => {}, () => {});
    } catch {}
  }

  function afterLogin(quiet) {
    ensureProfile();
    recordDevice();
    flushQueue()
      .then(() => syncLists())
      .then(changed => {
        if (changed) window.dispatchEvent(new CustomEvent("oman:accountsync"));
        if (!quiet) toastMsg("✓ Signed in — your saves follow you now");
      })
      .catch(() => {});
  }

  function ensureProfile() {
    if (!me) return;
    let name = displayName();
    if (!name) { try { name = localStorage.getItem("oman_reviewer_name") || ""; } catch {} }
    const country = (me.user_metadata && me.user_metadata.country) || null;
    client().from("profiles")
      .upsert({ id: me.id, name: name || null, country: country }, { onConflict: "id" })
      .then(() => {}, () => {});
  }

  function flushQueue() {
    const q = qRead();
    if (!me || !q.length) return Promise.resolve();
    return Promise.all(q.map(x => pushRow(x.kind, x.id, x.on, true)))
      .then(() => qWrite([]));
  }

  function syncLists() {
    if (!me) return Promise.resolve(false);
    const linkKey = "oman_acct_linked_" + me.id;
    const firstLink = !localStorage.getItem(linkKey);
    const tables = [
      { table: "user_saves",  key: "oman_saved" },
      { table: "user_visits", key: "oman_been"  }
    ];
    return Promise.all(tables.map(t =>
      client().from(t.table).select("spot_id").then(({ data, error }) => {
        if (error) throw error;
        const server = (data || []).map(r => r.spot_id);
        const local = readList(t.key);
        if (firstLink) {
          // union both ways: server gains what the phone had, phone gains
          // what the account had from other devices.
          const missing = local.filter(id => !server.includes(id));
          if (missing.length) {
            client().from(t.table)
              .upsert(missing.map(id => ({ user_id: me.id, spot_id: id })),
                      { onConflict: "user_id,spot_id" })
              .then(() => {}, () => {});
          }
          const union = [...new Set([...server, ...local])];
          const changed = union.length !== local.length;
          writeList(t.key, union);
          return changed;
        }
        // steady state: server is the truth
        const changed = server.length !== local.length ||
                        server.some(id => !local.includes(id));
        writeList(t.key, server);
        return changed;
      })
    )).then(flags => {
      try { localStorage.setItem(linkKey, "1"); } catch {}
      return flags.some(Boolean);
    });
  }

  function pushRow(kind, id, on, fromQueue) {
    const table = kind === "save" ? "user_saves" : "user_visits";
    const op = on
      ? client().from(table).upsert({ user_id: me.id, spot_id: id }, { onConflict: "user_id,spot_id" })
      : client().from(table).delete().eq("user_id", me.id).eq("spot_id", id);
    return op.then(({ error }) => { if (error) throw error; })
      .catch(err => {
        if (!fromQueue) qAdd(kind, id, on);
        else throw err;
      });
  }

  /* Called by app.js's Store on every toggle. Signed out: does nothing,
     which is exactly the app's old behaviour. */
  function pushSave(id, on) { if (me && sb) pushRow("save", id, on).catch(() => {}); else if (me) qAdd("save", id, on); }
  function pushBeen(id, on) { if (me && sb) pushRow("been", id, on).catch(() => {}); else if (me) qAdd("been", id, on); }

  window.addEventListener("online", () => { if (me && sb) flushQueue().catch(() => {}); });

  /* ----------------------------------------------------------------- review
     Same shape analytics.js sends, plus the account. RLS ties user_id to
     the session server-side, so it cannot be spoofed. */
  function review(spot, data) {
    if (!me || !sb) return Promise.resolve({ ok: false });
    const stars = Math.min(5, Math.max(0, parseInt(data.stars, 10) || 0)) || null;
    return client().from("reviews").insert({
      spot: spot || null,
      published: true,   // live immediately; Hussain hides/deletes from the stats desk
      stars: stars,
      verdict: stars ? (stars >= 4 ? "up" : stars <= 2 ? "down" : null) : null,
      name: String(data.name || "").trim().slice(0, 60) || null,
      tip: String(data.tip || "").trim().slice(0, 500) || null,
      device_id: (window.Analytics && Analytics.deviceId && Analytics.deviceId()) || null,
      email: me.email || null,
      user_id: me.id
    }).then(({ error }) => ({ ok: !error })).catch(() => ({ ok: false }));
  }

  /* ================================================================== UI ==
     One button in the top bar, one modal. The modal reuses the app's own
     .modal / .field / .pill styles so it looks native; the few classes
     that don't exist yet are injected below. */
  const CSS = `
  .acct-google{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;
    padding:11px;border-radius:12px;border:1.5px solid var(--line);background:#fff;
    font-weight:650;font-size:var(--fs-small);color:var(--ink);cursor:pointer;
    transition:transform .13s ease,box-shadow .13s ease}
  .acct-google:hover{box-shadow:var(--shadow)}
  .acct-google:active{transform:scale(.97)}
  .acct-gsi{display:flex;justify-content:center;min-height:44px}
  .acct-gsi[hidden],.acct-google[hidden]{display:none}
  .acct-div{display:flex;align-items:center;gap:10px;margin:16px 0;color:var(--muted);font-size:var(--fs-label)}
  .acct-div::before,.acct-div::after{content:"";flex:1;height:1px;background:var(--line)}
  .acct-btn{width:100%;padding:12px;border:none;border-radius:12px;background:var(--water);
    color:#fff;font-weight:650;font-size:var(--fs-small);cursor:pointer;transition:transform .13s ease}
  .acct-btn:active{transform:scale(.97)}
  .acct-btn[disabled]{opacity:.6}
  .acct-btn.ghost{background:var(--water-soft);color:var(--water-dark)}
  .acct-links{display:flex;justify-content:space-between;margin-top:12px;font-size:var(--fs-label)}
  .acct-links a{color:var(--water);cursor:pointer;text-decoration:none;font-weight:600}
  .acct-err{margin:10px 0 0;padding:9px 12px;border-radius:10px;background:#fdf0ee;
    color:#8c3b2e;font-size:var(--fs-small);line-height:1.4}
  .acct-ok{margin:10px 0 0;padding:9px 12px;border-radius:10px;background:#e7f4ea;
    color:#1e6b39;font-size:var(--fs-small);line-height:1.4}
  .acct-me{display:flex;align-items:center;gap:12px;margin-bottom:16px}
  .acct-ava{width:44px;height:44px;border-radius:50%;background:var(--water);color:#fff;
    font-size:var(--fs-title);font-weight:700;display:grid;place-items:center;flex:none}
  .acct-me b{font-size:var(--fs-body);word-break:break-all}
  .acct-me small{display:block;color:var(--muted);font-size:var(--fs-label);margin-top:2px}
  .acct-stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 16px}
  .acct-stat{background:var(--sand);border-radius:12px;padding:11px;text-align:center}
  .acct-stat b{display:block;font-size:var(--fs-title)}
  .acct-stat span{font-size:var(--fs-label);color:var(--muted)}
  #accountBtn .acct-dot{display:inline-block;width:7px;height:7px;border-radius:50%;
    background:#1e9e59;margin-left:5px;vertical-align:1px}
  .acct-seg{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:var(--sand-2);
    border-radius:12px;padding:4px;margin-bottom:16px}
  .acct-seg button{border:none;background:transparent;padding:9px 4px;border-radius:9px;
    font-weight:650;font-size:var(--fs-small);color:var(--muted);cursor:pointer;transition:all .18s ease}
  .acct-seg button.on{background:#fff;color:var(--ink);box-shadow:var(--shadow)}
  .acct-hint{font-size:var(--fs-label);color:var(--muted);margin-top:10px;line-height:1.5;text-align:center}
  .acct-rank{border-radius:14px;padding:13px 14px;margin:0 0 14px;color:#fff;position:relative;overflow:hidden}
  .acct-rank .rk-row{display:flex;align-items:baseline;gap:8px}
  .acct-rank b{font-size:var(--fs-body);letter-spacing:-.2px}
  .acct-rank .rk-n{margin-left:auto;font-size:var(--fs-label);opacity:.9}
  .acct-rank .rk-bar{height:6px;border-radius:99px;background:rgba(255,255,255,.28);margin-top:9px;overflow:hidden}
  .acct-rank .rk-bar i{display:block;height:100%;width:0%;background:#fff;border-radius:99px;
    transition:width .8s .15s cubic-bezier(.2,.8,.2,1)}
  .acct-rank .rk-next{font-size:var(--fs-label);opacity:.92;margin-top:7px}
  .acct-sec{border:1px solid var(--line);border-radius:14px;margin-bottom:10px;overflow:hidden;background:#fff}
  .acct-sec>button{width:100%;display:flex;align-items:center;gap:9px;padding:12px 14px;border:none;
    background:none;font:inherit;font-weight:650;font-size:var(--fs-small);cursor:pointer;color:var(--ink)}
  .acct-sec>button .n{margin-left:auto;font-size:var(--fs-label);color:var(--muted);background:var(--sand);
    padding:2px 9px;border-radius:99px}
  .acct-sec>button .c{color:#c0b8a8;font-size:var(--fs-label);transition:transform .25s ease;margin-left:2px}
  .acct-sec.open>button .c{transform:rotate(90deg);color:var(--water)}
  .acct-sec .lst{display:none;border-top:1px solid var(--sand-2)}
  .acct-sec.open .lst{display:block;max-height:240px;overflow-y:auto}
  .acct-row{width:100%;display:flex;align-items:center;gap:10px;padding:10px 14px;border:none;
    background:none;font:inherit;text-align:left;cursor:pointer;border-bottom:1px solid #f6f1e8}
  .acct-row:last-child{border-bottom:none}
  .acct-row:hover{background:#fbf8f2}
  .acct-row .nm{font-size:var(--fs-small);font-weight:600}
  .acct-row .sub{display:block;font-size:var(--fs-label);color:var(--muted);margin-top:1px}
  .acct-row .go{margin-left:auto;color:#c0b8a8;font-size:var(--fs-small)}
  .acct-row .e{flex:0 0 20px;text-align:center}
  .acct-empty{padding:14px;font-size:var(--fs-label);color:var(--muted);text-align:center}`;

  const GOOGLE_SVG = `<svg width="17" height="17" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.7l6.2 5.2C36.9 40.2 44 35 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>`;

  function injectUI() {
    const st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);

    const actions = document.querySelector(".topbar-actions");
    if (!actions) return;
    const b = document.createElement("button");
    b.className = "pill pill-ghost";
    b.id = "accountBtn";
    b.onclick = () => openModal();
    actions.insertBefore(b, actions.firstChild);
    paintButton();
  }

  function paintButton() {
    const b = $id("accountBtn");
    if (!b) return;
    if (me) {
      // First name if we have one — "👤 Hussain" reads as "this is my
      // account", where a bare glyph read as "log in (again?)".
      const nm = displayName();
      const short = nm ? nm.split(/\s+/)[0].slice(0, 10) : "";
      b.innerHTML = "👤 " + (short ? esc(short) : "") + "<span class=\"acct-dot\" aria-hidden=\"true\"></span>";
      b.setAttribute("aria-label", "Your account, signed in as " + (me.email || ""));
      b.title = me.email || "Signed in";
    } else {
      b.textContent = "👤 Sign in";
      b.setAttribute("aria-label", "Sign in or create an account");
      b.title = "Sign in";
    }
  }

  function displayName() {
    if (!me) return "";
    const m = me.user_metadata || {};
    return (m.full_name || m.name || "").trim();
  }

  /* One backdrop of its own — the unlock modal keeps #modalBackdrop. */
  function modalRoot() {
    let back = $id("acctBackdrop");
    if (back) return back;
    back = document.createElement("div");
    back.id = "acctBackdrop";
    back.className = "modal-backdrop";
    back.hidden = true;
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="Account">
        <button class="sheet-close" id="acctClose" aria-label="Close">✕</button>
        <div id="acctBody"></div>
      </div>`;
    document.body.appendChild(back);
    back.addEventListener("click", e => { if (e.target === back) closeModal(); });
    back.querySelector("#acctClose").onclick = closeModal;
    return back;
  }
  /* Why the panel was opened, when it wasn't the header button: a locked
     free plan passes { title, lead } and the signed-out view says that
     instead of the general "Your account" lines. Gone again on close. */
  let pitch = null;
  function closeModal() { const b = $id("acctBackdrop"); if (b) b.hidden = true; pitch = null; }

  function openModal(view, why) {
    pitch = (why && why.title) ? why : null;
    // Opened for any other reason (header, a review, a question): app.js must
    // not pop a plan open after this sign-in, so forget the one it remembered.
    if (!pitch) { try { localStorage.removeItem("oman_plan_want"); } catch {} }
    const back = modalRoot();
    back.hidden = false;
    const body = back.querySelector("#acctBody");
    body.innerHTML = `<h2>Your account</h2><p>One moment…</p>`;
    init().then(() => {
      if (!window.supabase) {
        body.innerHTML = `<h2>Your account</h2>
          <p>You're offline right now. Your saves still work on this phone —
             sign in when you're back on a network and they'll sync up.</p>`;
        return;
      }
      render(view || (me ? "me" : "login"));
    });
  }

  function render(view) {
    const body = $id("acctBody");
    if (!body) return;

    /* ---- signed in: profile, rank, and the two lists ---- */
    if (view === "me" && me) {
      const D = window.OMAN_DATA || {};
      const all = [...(D.spots || []), ...(D.itineraries || [])];
      const find = id => all.find(x => x.id === id);
      const savedIds = readList("oman_saved");
      const beenIds = readList("oman_been");
      const nm = displayName();
      const letter = (nm || me.email || "?").slice(0, 1).toUpperCase();

      // The same rank the HUD shows — app.js packages it (window.__omanRank).
      const rk = (window.__omanRank && window.__omanRank()) || null;
      let rankHtml = "";
      if (rk) {
        const span = rk.next ? (rk.next.at - rk.floor) : 1;
        const into = rk.next ? (rk.count - rk.floor) : 1;
        const pct = Math.max(4, Math.min(100, Math.round(into / span * 100)));
        rankHtml = `
        <div class="acct-rank" style="background:${esc(rk.color || "#0d5c63")}">
          <div class="rk-row"><b>🧭 ${esc(rk.name)}</b>
            <span class="rk-n">${rk.count} of ${rk.total} places</span></div>
          <div class="rk-bar"><i data-pct="${pct}"></i></div>
          <div class="rk-next">${rk.next
            ? esc(`${rk.next.at - rk.count} more place${rk.next.at - rk.count === 1 ? "" : "s"} to ${rk.next.name}`)
            : "Top of the ladder — you've done it all."}</div>
        </div>`;
      }

      const rowsFor = ids => {
        const rows = ids.map(find).filter(Boolean).map(s => `
          <button class="acct-row" data-open="${esc(s.id)}">
            <span class="e">${s.cat === "itineraries" ? "🗺️" : "📍"}</span>
            <span><span class="nm">${esc(s.name)}</span>
            <span class="sub">${esc(s.type || (s.cat === "itineraries" ? "Trip plan" : ""))}</span></span>
            <span class="go">›</span>
          </button>`).join("");
        return rows || `<div class="acct-empty">Nothing here yet — go explore.</div>`;
      };

      body.innerHTML = `
        <h2>Your account</h2>
        <div class="acct-me">
          <span class="acct-ava">${esc(letter)}</span>
          <div><b>${esc(nm || me.email || "Signed in")}</b>
          <small>${nm ? esc(me.email || "") + " · " : ""}synced to this account</small></div>
        </div>
        ${rankHtml}
        <div class="acct-sec" id="secSaved">
          <button>♥ Saved<span class="n">${savedIds.length}</span><span class="c">›</span></button>
          <div class="lst">${rowsFor(savedIds)}</div>
        </div>
        <div class="acct-sec" id="secBeen">
          <button>✓ Been there<span class="n">${beenIds.length}</span><span class="c">›</span></button>
          <div class="lst">${rowsFor(beenIds)}</div>
        </div>
        <button class="acct-btn ghost" id="acctOut" style="margin-top:6px">Sign out</button>
        <p style="font-size:var(--fs-label);color:var(--muted);margin-top:12px">
          Signing out keeps everything on this phone; it just stops syncing.</p>`;

      // animate the rank bar in
      requestAnimationFrame(() => {
        const bar = body.querySelector(".rk-bar i");
        if (bar) bar.style.width = bar.dataset.pct + "%";
      });
      // fold the lists open/shut
      body.querySelectorAll(".acct-sec > button").forEach(btn =>
        btn.onclick = () => btn.parentElement.classList.toggle("open"));
      // a place row opens its sheet, exactly like tapping its card
      body.querySelectorAll(".acct-row").forEach(r => r.onclick = () => {
        closeModal();
        window.dispatchEvent(new CustomEvent("oman:openspot", { detail: r.dataset.open }));
      });
      body.querySelector("#acctOut").onclick = () => {
        client().auth.signOut().then(() => { me = null; paintButton(); render("login"); tell(); });
      };
      return;
    }

    /* ---- password recovery (arrived from the reset email) ---- */
    if (view === "recover") {
      body.innerHTML = `
        <h2>New password</h2>
        <p>You followed the reset link — set the new password here.</p>
        <div class="field"><label for="acctPw2">New password</label>
          <input type="password" id="acctPw2" autocomplete="new-password" minlength="8" placeholder="At least 8 characters"></div>
        <button class="acct-btn" id="acctSetPw">Save password</button>
        <div id="acctMsg"></div>`;
      body.querySelector("#acctSetPw").onclick = () => {
        const pw = body.querySelector("#acctPw2").value;
        if (pw.length < 8) return msg("err", "8 characters minimum.");
        client().auth.updateUser({ password: pw })
          .then(({ error }) => error ? msg("err", error.message) : render("me"));
      };
      const back = modalRoot(); back.hidden = false;
      return;
    }

    /* ---- signed out: sign in / create account, one clear mode at a time ----
       The old panel was a sign-in form with "create an account" hidden in a
       small link; people read it as login-only. A segmented switch makes the
       two jobs equal, and Create asks for a NAME, which the profile keeps
       and reviews get prefilled with. */
    const mode = view === "signup" ? "signup" : "signin";
    body.innerHTML = `
      <h2>${pitch ? esc(pitch.title) : "Your account"}</h2>
      <p>${pitch ? esc(pitch.lead || "") : `Free. Your ♥ saves, ✓ been-theres, reviews and explorer rank follow
         you onto any phone. Signing in also opens the two free plans.`}</p>
      <div class="acct-seg" role="tablist">
        <button id="segIn"${mode === "signin" ? ' class="on"' : ""}>Sign in</button>
        <button id="segUp"${mode === "signup" ? ' class="on"' : ""}>Create account</button>
      </div>
      <div id="acctGoogleWrap" hidden>
        <div class="acct-gsi" id="acctGsi"></div>
        <button class="acct-google" id="acctGoogle" hidden>${GOOGLE_SVG} Continue with Google</button>
        <div class="acct-div">or with email</div>
      </div>
      ${mode === "signup" ? `
      <div class="field"><label for="acctName">Your name</label>
        <input type="text" id="acctName" autocomplete="name" maxlength="60" placeholder="How should the guide greet you?"></div>
      <div class="field"><label for="acctFrom">Where are you from?</label>
        <select id="acctFrom" autocomplete="country-name">
          <option value="">Choose your country</option>
          ${COUNTRIES.map(c => `<option>${esc(c)}</option>`).join("")}
        </select></div>` : ""}
      <div class="field"><label for="acctEmail">Email</label>
        <input type="email" id="acctEmail" autocomplete="email" placeholder="you@example.com"></div>
      <div class="field"><label for="acctPw">Password</label>
        <input type="password" id="acctPw" autocomplete="${mode === "signup" ? "new-password" : "current-password"}"
          placeholder="${mode === "signup" ? "At least 8 characters" : "Your password"}"></div>
      ${mode === "signup"
        ? `<button class="acct-btn" id="acctUp">Create my account</button>
           <p class="acct-hint">We'll email you a confirmation link — one tap and you're in.</p>
           <div class="acct-links"><span></span><a id="acctMagic">Or skip passwords: email me a sign-in link</a><span></span></div>`
        : `<button class="acct-btn" id="acctIn">Sign in</button>
           <div class="acct-links">
             <a id="acctMagic">Email me a sign-in link</a>
             <a id="acctForgot">Forgot password?</a>
           </div>`}
      <div id="acctMsg"></div>`;

    const email = () => (body.querySelector("#acctEmail").value || "").trim().toLowerCase();
    const pw = () => body.querySelector("#acctPw").value || "";
    const nameField = () => { const n = body.querySelector("#acctName"); return n ? n.value.trim().slice(0, 60) : ""; };
    const redirect = location.origin + location.pathname;
    const needEmail = () => {
      if (email().indexOf("@") > 0) return true;
      msg("err", "Enter your email first."); return false;
    };

    body.querySelector("#segIn").onclick = () => render("signin");
    body.querySelector("#segUp").onclick = () => render("signup");

    body.querySelector("#acctGoogle").onclick = () => {
      client().auth.signInWithOAuth({ provider: "google", options: { redirectTo: redirect } })
        .then(({ error }) => { if (error) msg("err", error.message); });
    };
    // Google's button when the client ID is set, the redirect one if not
    // or if Google's script won't load. Elements are taken now: switching
    // Sign in / Create account rebuilds the panel before this resolves.
    const gWrap = body.querySelector("#acctGoogleWrap");
    const gBox = body.querySelector("#acctGsi");
    const classic = () => { gBox.hidden = true; body.querySelector("#acctGoogle").hidden = false; };
    googleEnabled().then(on => {
      if (!on || !gWrap.isConnected) return;
      gWrap.hidden = false;
      if (!cfg.googleClientId) return classic();
      gisInit().then(() => {
        if (!gBox.isConnected) return;
        google.accounts.id.renderButton(gBox, {
          type: "standard", theme: "outline", size: "large",
          text: "continue_with", shape: "pill", logo_alignment: "center",
          locale: "en",   // the guide is in English; Google would follow the browser
          width: Math.max(200, Math.min(400, gBox.offsetWidth || 320))   // Google's limits
        });
      }).catch(() => { if (gBox.isConnected) classic(); });
    });

    const inBtn = body.querySelector("#acctIn");
    if (inBtn) inBtn.onclick = () => {
      if (!needEmail()) return;
      if (!pw()) return msg("err", "Enter your password (or use the sign-in link below).");
      client().auth.signInWithPassword({ email: email(), password: pw() })
        .then(({ error }) => {
          if (!error) return render("me");
          msg("err", /confirm/i.test(error.message)
            ? "Almost there — confirm your email first (check your inbox, the spam folder too)."
            : /invalid/i.test(error.message)
            ? "That email + password don't match. Mistyped? Or tap \"Email me a sign-in link\" below — no password needed."
            : error.message);
        });
    };

    const upBtn = body.querySelector("#acctUp");
    if (upBtn) upBtn.onclick = () => {
      if (!nameField()) return msg("err", "Tell us your name first — it's how the guide greets you, and how a published review gets credited.");
      if (!needEmail()) return;
      if (pw().length < 8) return msg("err", "Pick a password of at least 8 characters.");
      // The name and country ride along as user metadata (the profiles
      // trigger copies them server-side); the name also prefills reviews.
      const fromEl = body.querySelector("#acctFrom");
      const country = fromEl ? fromEl.value.trim().slice(0, 56) : "";
      try { localStorage.setItem("oman_reviewer_name", nameField()); } catch {}
      client().auth.signUp({ email: email(), password: pw(),
                             options: { emailRedirectTo: redirect,
                                        data: { full_name: nameField(),
                                                country: country || null } } })
        .then(({ data, error }) => {
          if (error) return msg("err", error.message);
          // Supabase quietly succeeds for an address that already has an
          // account (no leaking who's registered) — same message either way.
          msg("ok", "📬 Almost done, " + esc(nameField().split(/\s+/)[0]) +
            " — we've emailed <b>" + esc(email()) + "</b> a confirmation link. Tap it and you're in.");
        });
    };

    body.querySelector("#acctMagic").onclick = () => {
      if (!needEmail()) return;
      client().auth.signInWithOtp({ email: email(), options: { emailRedirectTo: redirect } })
        .then(({ error }) => error
          ? msg("err", error.message)
          : msg("ok", "📬 Sign-in link sent to <b>" + esc(email()) + "</b> — open it on this device."));
    };
    const forgot = body.querySelector("#acctForgot");
    if (forgot) forgot.onclick = () => {
      if (!needEmail()) return;
      client().auth.resetPasswordForEmail(email(), { redirectTo: redirect })
        .then(({ error }) => error
          ? msg("err", error.message)
          : msg("ok", "📬 Password reset link sent to <b>" + esc(email()) + "</b>."));
    };

    function msg(kind, text) {
      const m = body.querySelector("#acctMsg");
      if (m) m.innerHTML = `<div class="acct-${kind === "err" ? "err" : "ok"}">${text}</div>`;
    }
  }

  function msg(kind, text) {  // used by the recover view
    const m = $id("acctMsg");
    if (m) m.innerHTML = `<div class="acct-${kind === "err" ? "err" : "ok"}">${esc(text)}</div>`;
  }

  function toastMsg(text) {
    const t = $id("toast");
    if (!t) return;
    t.textContent = text; t.hidden = false;
    clearTimeout(toastMsg._t);
    toastMsg._t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  /* -------------------------------------------------------------------- boot */
  if (enabled) {
    const boot = () => {
      injectUI();
      if (hasSession()) init();   // returning user or an auth redirect landing
    };
    document.readyState === "loading"
      ? document.addEventListener("DOMContentLoaded", boot)
      : boot();
  }

  return {
    enabled: enabled,
    user: () => me,
    signedIn: signedIn,
    open: openModal,
    close: closeModal,
    pushSave: pushSave,
    pushBeen: pushBeen,
    review: review
  };
})();
