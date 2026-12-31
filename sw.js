// Garde l'application complète sur l'appareil : elle s'ouvre tout de suite,
// même avec un réseau lent ou coupé. Une version est téléchargée en entier avant
// de servir : deux versions ne se mélangent jamais. À changer à chaque mise en
// ligne. Les données Firebase (alertes, comptes) ne passent pas par ce cache.
const VERSION = 28;
const CACHE = `alerte-secours-complet-${VERSION}`;
const OUTILS = "alerte-secours-outils"; // bibliothèque Firebase, figée par son numéro de version
const FIREBASE = ["app", "app-check", "auth", "firestore"].map((m) => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${m}.js`);
const FICHIERS = ["./", "index.html", "css/style.css", "icons/ouverture.webp", "css/vendor-leaflet.css", "js/vendor/lucide.min.js", "js/vendor/leaflet.js",
  ...["app", "citoyen", "pompier", "constants", "utils", "reports", "auth", "firebase-config", "map", "reportCard", "casernes", "routing", "tomtom-config", "groupes", "stats", "actions", "fiche", "equipe", "photos", "session", "alarme", "garde", "anim", "theme", "icones", "sauvegarde"].map((f) => `js/${f}.js`)];

const adresse = (f) => new URL(f, self.registration.scope).href;
const CONNUS = new Set(FICHIERS.map(adresse));
// Sur le PC de développement, rien n'est gardé : le code modifié se voit aussitôt.
const LOCAL = ["localhost", "127.0.0.1"].includes(self.location.hostname);

self.addEventListener("install", (e) => {
  if (LOCAL) return self.skipWaiting();
  e.waitUntil(
    (async () => {
      const recus = await Promise.all(
        FICHIERS.map(async (f) => {
          const r = await fetch(`${adresse(f)}?v=${VERSION}`, { cache: "reload" });
          if (!r.ok) throw new Error(`${f} : ${r.status}`);
          return [adresse(f), r];
        })
      );
      const c = await caches.open(CACHE);
      await Promise.all(recus.map(([a, r]) => c.put(a, r)));
      // Sans attendre : si cela échoue, la bibliothèque sera gardée à l'usage.
      caches.open(OUTILS).then((o) => Promise.all(FIREBASE.map(async (u) => (await o.match(u)) || o.add(u)))).catch(() => {});
      // Sans danger pour une page ouverte : elle a déjà chargé tous ses fichiers.
      await self.skipWaiting();
    })()
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((n) => Promise.all(n.filter((x) => x.startsWith("alerte-secours-") && x !== CACHE && (LOCAL || x !== OUTILS)).map((x) => caches.delete(x))))
      // Retire la bibliothèque Firebase d'une version précédente.
      .then(() => caches.open(OUTILS))
      .then(async (o) => Promise.all((await o.keys()).filter((r) => !FIREBASE.includes(r.url)).map((r) => o.delete(r))))
      .then(() => self.clients.claim())
  );
});
async function garder(nom, requete, reponse) {
  if (reponse.ok) await (await caches.open(nom)).put(requete, reponse);
}
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (LOCAL || e.request.method !== "GET") return;
  if (FIREBASE.includes(url.href)) {
    e.respondWith(
      caches.match(url.href, { cacheName: OUTILS }).then(
        (r) =>
          r ||
          fetch(e.request).then((n) => {
            e.waitUntil(garder(OUTILS, url.href, n.clone()));
            return n;
          })
      )
    );
    return;
  }
  if (url.origin !== self.location.origin) return;
  const cle = url.origin + url.pathname;
  if (CONNUS.has(cle)) {
    e.respondWith(caches.match(cle, { cacheName: CACHE }).then((r) => r || fetch(e.request)));
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        e.waitUntil(garder(CACHE, cle, r.clone()));
        return r;
      })
      .catch(async () => (await caches.match(cle)) || Response.error())
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow("./")))
  );
});
