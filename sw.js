// Garde une copie de l'application pour qu'elle s'ouvre avec un réseau faible.
// Le réseau passe toujours en premier : une mise à jour du site est visible au
// chargement suivant. Les données Firebase ne passent pas par ce cache.
const CACHE = "alerte-secours-v23";
const FICHIERS = ["./", "index.html", "css/style.css", "icons/ouverture.webp", "css/vendor-leaflet.css", "js/vendor/lucide.min.js", "js/vendor/leaflet.js",
  ...["app", "citoyen", "pompier", "constants", "utils", "reports", "auth", "firebase-config", "map", "reportCard", "casernes", "routing", "tomtom-config", "groupes", "stats", "actions", "fiche", "equipe", "photos", "session", "alarme", "garde", "anim", "theme", "icones"].map((f) => `js/${f}.js`)];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("alerte-secours-") && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const firebase = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  if (e.request.method !== "GET" || (url.origin !== location.origin && !firebase)) return;
  e.respondWith(
    // "no-cache" : le navigateur vérifie auprès du serveur que sa copie est à jour.
    fetch(e.request, url.origin === location.origin ? { cache: "no-cache" } : undefined)
      .then((r) => {
        if (r.ok) {
          const copie = r.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copie)));
        }
        return r;
      })
      .catch(async () => (await caches.match(e.request)) || Response.error())
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow("./")))
  );
});
