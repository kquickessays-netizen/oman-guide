/* Service worker, makes the app installable and usable offline in a wadi
   with no signal. Bump CACHE when you change content, or users keep the old
   version until the cache expires. */
const CACHE = "oman-v224";

const CORE = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/app.js",
  "./js/look.js",
  "./js/icons.js",
  "./js/planner.js",
  "./js/unlock.js",
  "./js/analytics.js",
  "./js/account.js",
  "./data/content.js",
  "./manifest.webmanifest",
  "./icons/icon-192.png?v=2",
  "./icons/icon-512.png?v=2"
];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE)
      // cache:"reload" skips the browser's HTTP cache, so a new worker never
      // seeds its cache with files a previous visit left behind.
      .then(c => c.addAll(CORE.map(u => new Request(u, { cache: "reload" }))).catch(() => {}))
      /* NO automatic skipWaiting. The page decides when the new build takes
         over: instantly if the reader has not started reading yet, or on a
         tap if they have. Auto-activating here used to mean the reload could
         land mid-scroll. See the registration block in index.html. */
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The page asks the waiting worker to take over when the reader taps "Update".
// Without this a new build sits in the wings until every tab is closed.
self.addEventListener("message", e => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;

  // Never cache the Gumroad licence check, analytics or Google sign-in, straight to network.
  if (req.url.includes("api.gumroad.com") || req.url.includes(".supabase.co") ||
      req.url.includes("accounts.google.com")) return;
  // Google Analytics: its script and its hits always go straight to Google.
  if (req.url.includes("googletagmanager.com") || req.url.includes("google-analytics.com")) return;
  // PayPal checkout and the Calendly booking widget are live services:
  // never serve them from cache, never store them.
  if (req.url.includes("paypal.com") || req.url.includes("calendly.com")) return;

  // Video streams in ranges straight from the network; never cached.
  if (req.destination === "video" || /\.mp4(\?|$)/.test(req.url)) return;

  // An email sign-in link (?token_hash=…): never store a URL carrying a token.
  if (req.url.includes("token_hash=")) return;

  // Network-first for our own data so edits show up; cache as fallback.
  if (req.url.includes("/data/")) {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Images and icons never change once published, pure cache-first.
  if (req.destination === "image") {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
        return res;
      }))
    );
    return;
  }

  /* Shell, css, js: NETWORK-FIRST with a cache fallback.
     This was stale-while-revalidate, which hands over the cached copy and
     fetches the update behind your back, so the reload after a deploy always
     rendered the PREVIOUS build. That is invisible to a traveller and
     infuriating to anyone editing the site: "I refreshed, nothing changed, I
     had to open another browser profile."

     Network-first costs one small request when there IS a network (these are
     a few tens of KB from a CDN) and behaves identically the moment there
     isn't: the fetch rejects, and the cached copy is served. Offline in a
     wadi still works, which is the whole point of the worker. A short timeout
     keeps a flaky roadside connection from stalling the page: if the network
     hasn't answered in 3.5s, serve the cache and let the fetch refill it. */
  e.respondWith((async () => {
    const cached = await caches.match(req);
    const net = fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    });
    if (!cached) return net;
    try {
      const timeout = new Promise(resolve => setTimeout(() => resolve(null), 3500));
      const res = await Promise.race([net.catch(() => null), timeout]);
      return res || cached;
    } catch {
      return cached;
    }
  })());
});
