// Statistiques du poste de commandement et export pour un SIG.
import { TYPES, STATUTS, dangerDe } from "./constants.js";
import { caserneDe } from "./casernes.js";
import { escapeHtml } from "./utils.js";
import { heure } from "./groupes.js";

const PERIODES = [[7, "7 jours"], [30, "30 jours"], [90, "90 jours"], [0, "Tout"]];
let jours = 30;

const minutes = (a, b) => (a?.toMillis && b ? (a.toMillis() - b) / 60000 : null);
const libelle = (liste, id) => liste.find((x) => x.id === id)?.label || "";

// Premier passage à un statut d'intervention, même si "Affecté" a été sauté.
function delaiPrise(r) {
  const d = [r.affecteLe, r.enrouteLe, r.surplaceLe].map((t) => minutes(t, heure(r))).filter((x) => x !== null);
  return d.length ? Math.min(...d) : null;
}

export function mediane(valeurs) {
  const v = valeurs.filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function duree(min) {
  if (min === null) return "Pas encore mesuré";
  if (min < 1) return "< 1 min";
  return min < 90 ? `${Math.round(min)} min` : `${(min / 60).toFixed(1).replace(".", ",")} h`;
}

const compter = (liste, cle) =>
  liste.reduce((acc, r) => {
    const k = cle(r);
    if (k) acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

// ---------- Mouvement ----------

const calme = window.matchMedia("(prefers-reduced-motion: reduce)");
const adoucir = (x) => 1 - (1 - x) ** 3;

// Fait défiler un nombre depuis sa valeur précédente. Les barres, elles, sont
// animées par le CSS. Une valeur inchangée ne bouge pas : pendant la réception
// en direct, seul ce qui change attire l'œil.
function defiler(el, cible, texte = (n) => String(Math.round(n))) {
  const depart = el.valeur ?? 0;
  cancelAnimationFrame(el.anim);
  el.valeur = cible;
  if (cible === null || cible === depart || calme.matches || document.hidden) {
    el.textContent = texte(cible);
    return;
  }
  const t0 = performance.now();
  const pas = (t) => {
    const p = Math.min(1, Math.max(0, (t - t0) / 900));
    el.textContent = texte((depart ?? 0) + (cible - (depart ?? 0)) * adoucir(p));
    if (p < 1) el.anim = requestAnimationFrame(pas);
  };
  el.anim = requestAnimationFrame(pas);
}

// ---------- Tableau de bord ----------

const ETAPES = ["nouveau", "affecte", "enroute", "surplace"];
const DANGERS_BARRE = [
  { id: "oui", label: "Oui", color: "#D62828" },
  { id: "non", label: "Non", color: "#1E6091" },
  { id: "nsp", label: "Je ne sais pas", color: "#7C8691" },
];

const carte = (id, titre, contenu = "", classe = "") =>
  `<section class="tb-carte ${classe}"><h3 id="${id}-titre">${titre}</h3>${contenu}<div id="${id}"></div></section>`;

const SQUELETTE = `
  <div class="stat-periodes" id="tb-periodes">${PERIODES.map(([j, nom]) => `<button type="button" class="filter-btn" data-jours="${j}">${nom}</button>`).join("")}</div>
  <div class="tb-cles">
    <div class="tb-principal"><b id="k-ev">0</b><span id="l-ev">événements</span><small id="k-recus"></small></div>
    <div><b id="k-ouverts">0</b><span>à traiter ou en cours</span></div>
    <div><b id="k-faux">0</b><span id="l-faux">fausses alertes</span></div>
    <div><b id="k-prise">0</b><span>avant prise en charge</span><small>délai médian</small></div>
    <div><b id="k-arrivee">0</b><span>avant arrivée sur place</span><small>délai médian</small></div>
  </div>
  <div class="tb-grille">
    <section class="tb-carte tb-large" id="tb-film">
      <h3>Les événements dans l'ordre</h3>
      <div class="tb-legende"><span><i style="background:#D62828"></i>Personnes en danger</span><span><i style="background:#1E6091"></i>Autres événements</span></div>
      <div id="tb-carte-film"></div>
      <div class="tb-lecture">
        <button type="button" id="tb-jouer"><i data-lucide="play"></i><span>Rejouer</span></button>
        <input type="range" id="tb-curseur" min="0" value="0" aria-label="Avancement" />
        <output id="tb-date"></output>
      </div>
    </section>
    ${carte("g-temps", "Événements dans le temps", "", "tb-large")}
    ${carte("g-etapes", "Interventions ouvertes, par étape")}
    ${carte("g-danger", "Personnes blessées ou en danger")}
    ${carte("g-type", "Par type")}
    ${carte("g-caserne", "Par caserne, affectée ou la plus proche")}
    ${carte("g-heure", "Par heure de la journée", "", "tb-large")}
  </div>
  <details class="tb-chiffres"><summary>Voir les chiffres en tableau</summary><div id="tb-tables"></div></details>
  <div class="stat-export">
    <p>Export des événements de la période, fausses alertes comprises, sans nom, téléphone, repère, texte ni photo. Le GeoJSON s'ouvre directement dans QGIS (WGS 84).</p>
    <button type="button" class="outline-btn" data-export="geojson">Exporter en GeoJSON</button>
    <button type="button" class="outline-btn" data-export="csv">Exporter en CSV</button>
  </div>
  <div class="tb-bulle" id="tb-bulle" role="status"></div>`;

let donnees = { evenements: [], tous: [] };
let elargir = null; // demande une période plus longue que celle chargée
let film = null;
const $ = (id) => document.getElementById(id);

// evenements : signalements principaux ; tous : signalements reçus. La page
// n'est construite qu'une fois, puis mise à jour : les animations partent des
// valeurs déjà affichées.
export function renderStats(el, evenements, tous, surElargir) {
  elargir = surElargir;
  donnees = { evenements, tous };
  if (!$("tb-periodes")) {
    el.innerHTML = SQUELETTE;
    film?.arreter();
    film = creerFilm();
    $("tb-periodes").addEventListener("click", (e) => {
      const b = e.target.closest("[data-jours]");
      if (!b) return;
      jours = Number(b.dataset.jours);
      elargir?.(jours);
      actualiser(el);
    });
    el.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => exporter(selection().periode, b.dataset.export)));
    brancherBulle(el);
    // Laisse le navigateur peindre l'état vide, sinon les barres ne poussent pas.
    void el.offsetHeight;
  }
  actualiser(el);
  elargir?.(jours);
}

function selection() {
  const debut = jours ? Date.now() - jours * 864e5 : 0;
  const periode = donnees.evenements.filter((r) => heure(r) >= debut);
  return { periode, ev: periode.filter((r) => r.status !== "faux"), recus: donnees.tous.filter((r) => heure(r) >= debut) };
}

function actualiser(el) {
  const { periode, ev, recus } = selection();
  el.querySelectorAll("[data-jours]").forEach((b) => {
    const actif = Number(b.dataset.jours) === jours;
    b.classList.toggle("active", actif);
    b.setAttribute("aria-pressed", actif);
  });

  const ouverts = ev.filter((r) => ETAPES.includes(r.status));
  defiler($("k-ev"), ev.length);
  $("k-recus").textContent = `${recus.length} signalement${recus.length > 1 ? "s" : ""} reçu${recus.length > 1 ? "s" : ""}`;
  defiler($("k-ouverts"), ouverts.length);
  $("k-ouverts").parentElement.classList.toggle("vif", ouverts.some((r) => r.status === "nouveau"));
  const faux = periode.length - ev.length;
  defiler($("k-faux"), faux);
  $("l-ev").textContent = ev.length > 1 ? "événements" : "événement";
  $("l-faux").textContent = faux > 1 ? "fausses alertes" : "fausse alerte";
  [["k-prise", mediane(ev.map((r) => delaiPrise(r)))], ["k-arrivee", mediane(ev.map((r) => minutes(r.surplaceLe, heure(r))))]].forEach(([id, v]) => {
    $(id).classList.toggle("texte", v === null);
    defiler($(id), v, duree);
  });

  const temps = parPeriode(ev);
  const heures = Array.from({ length: 24 }, (_, h) => ({ cle: h, nom: `${h} h`, bulle: `De ${h} h à ${h + 1} h`, n: 0 }));
  ev.forEach((r) => heures[new Date(heure(r)).getHours()].n++);
  const types = trier(compter(ev, (r) => libelle(TYPES, r.type)));
  const casernes = trier(compter(ev, (r) => caserneDe(r)?.caserne.name));

  colonnes($("g-temps"), temps);
  colonnes($("g-heure"), heures, (x) => x.cle % 6 === 0);
  barres($("g-type"), types);
  barres($("g-caserne"), casernes.slice(0, 8));
  etapes($("g-etapes"), ouverts);
  danger($("g-danger"), ev);
  film.charger(ev);

  const table = (titre, lignes) =>
    `<table><caption>${titre}</caption><tbody>${lignes.filter((l) => l.n).map((l) => `<tr><th scope="row">${escapeHtml(l.bulle || l.nom)}</th><td>${l.n}</td></tr>`).join("") || "<tr><td>Aucune donnée</td></tr>"}</tbody></table>`;
  $("tb-tables").innerHTML = table("Dans le temps", temps) + table("Par heure", heures) + table("Par type", types) + table("Par caserne", casernes);
}

const trier = (compte) => Object.entries(compte).sort((a, b) => b[1] - a[1]).map(([nom, n]) => ({ cle: nom, nom, n }));

// Une colonne par jour, par semaine ou par mois selon la période choisie.
function parPeriode(ev) {
  const pas = jours === 0 ? "mois" : jours > 30 ? "semaine" : "jour";
  const debutDe = (ts) => {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    if (pas === "semaine") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (pas === "mois") d.setDate(1);
    return d;
  };
  const premier = jours ? Date.now() - (jours - 1) * 864e5 : Math.min(Date.now(), ...ev.map(heure));
  const seaux = [];
  // Au-delà de 36 mois, on ne garde que les plus récents.
  for (let d = debutDe(premier); d <= new Date() && seaux.length < 400; ) {
    const court = pas === "mois" ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" };
    const long = pas === "mois" ? { month: "long", year: "numeric" } : { weekday: "long", day: "numeric", month: "long" };
    seaux.push({
      cle: `${pas}${d.getTime()}`,
      nom: d.toLocaleDateString("fr-FR", court),
      bulle: (pas === "semaine" ? "Semaine du " : "") + d.toLocaleDateString("fr-FR", pas === "semaine" ? { day: "numeric", month: "long" } : long),
      n: 0,
    });
    d = new Date(d);
    if (pas === "mois") d.setMonth(d.getMonth() + 1);
    else d.setDate(d.getDate() + (pas === "semaine" ? 7 : 1));
  }
  const parCle = new Map(seaux.map((x) => [x.cle, x]));
  ev.forEach((r) => {
    const x = parCle.get(`${pas}${debutDe(heure(r)).getTime()}`);
    if (x) x.n++;
  });
  return seaux.slice(-36);
}

// Réutilise les éléments déjà affichés (même clé), pour que le CSS anime le
// passage de l'ancienne valeur à la nouvelle.
function synchroniser(parent, liste, creer, maj) {
  const anciens = new Map([...parent.children].map((n) => [n.dataset.cle, n]));
  const noeuds = liste.map((x, i) => {
    const cle = String(x.cle);
    const n = anciens.get(cle) || Object.assign(document.createElement("div"), { innerHTML: creer(x) });
    n.dataset.cle = cle;
    n.style.setProperty("--i", Math.min(i, 24));
    return n;
  });
  const change = noeuds.length !== parent.children.length || noeuds.some((n, i) => parent.children[i] !== n);
  if (change) parent.replaceChildren(...noeuds);
  void parent.offsetHeight;
  noeuds.forEach((n, i) => maj(n, liste[i], i));
}

const vide = (el, estVide) => el.classList.toggle("tb-vide", estVide);

function colonnes(el, liste, etiquette) {
  const max = Math.max(0, ...liste.map((x) => x.n));
  vide(el, !max);
  el.className = `tb-colonnes ${max ? "" : "tb-vide"}`;
  el.setAttribute("aria-hidden", "true"); // mêmes chiffres dans le tableau
  // Une étiquette sur "ecart" colonnes, en partant de la dernière.
  const ecart = Math.ceil(liste.length / (el.clientWidth < 520 ? 5 : 10));
  etiquette ??= (x, i) => (liste.length - 1 - i) % ecart === 0;
  const sommet = liste.findIndex((x) => x.n === max);
  synchroniser(
    el,
    liste,
    () => '<b></b><i></i><span></span>',
    (n, x, i) => {
      n.className = "tb-colonne";
      n.dataset.bulle = `${x.bulle} : ${x.n} événement${x.n > 1 ? "s" : ""}`;
      n.children[0].textContent = max && i === sommet ? x.n : "";
      n.children[1].style.height = `${max ? (x.n / max) * 130 : 0}px`;
      n.children[2].textContent = etiquette(x, i) ? x.nom : "";
    }
  );
}

function barres(el, liste) {
  const max = Math.max(1, ...liste.map((x) => x.n));
  el.className = `tb-barres ${liste.length ? "" : "tb-vide"}`;
  synchroniser(
    el,
    liste,
    (x) => `<span>${escapeHtml(x.nom)}</span><b>0</b><i><u></u></i>`,
    (n, x) => {
      defiler(n.children[1], x.n);
      n.querySelector("u").style.width = `${(x.n / max) * 100}%`;
    }
  );
}

function etapes(el, ouverts) {
  el.className = "tb-etapes";
  const n = compter(ouverts, (r) => r.status);
  synchroniser(
    el,
    ETAPES.map((id) => ({ cle: id, n: n[id] || 0 })),
    (x) => `<b>0</b><span>${STATUTS[x.cle].label}</span>`,
    (noeud, x) => {
      noeud.style.setProperty("--c", STATUTS[x.cle].color);
      noeud.classList.toggle("plein", x.n > 0);
      defiler(noeud.children[0], x.n);
    }
  );
}

function danger(el, ev) {
  const n = compter(ev, (r) => dangerDe(r).id);
  el.className = `tb-danger ${ev.length ? "" : "tb-vide"}`;
  if (!el.children.length) {
    el.innerHTML = `<div class="tb-segments">${DANGERS_BARRE.map((d) => `<i style="background:${d.color}"></i>`).join("")}</div>
      <ul>${DANGERS_BARRE.map((d) => `<li><i style="background:${d.color}"></i><span>${d.label}</span><b>0</b></li>`).join("")}</ul>`;
    void el.offsetHeight;
  }
  DANGERS_BARRE.forEach((d, i) => {
    const v = n[d.id] || 0;
    const segment = el.querySelectorAll(".tb-segments i")[i];
    segment.style.flexGrow = v;
    segment.classList.toggle("nul", !v);
    segment.dataset.bulle = `${d.label} : ${v} sur ${ev.length}`;
    defiler(el.querySelectorAll("li b")[i], v);
  });
}

function brancherBulle(el) {
  const bulle = $("tb-bulle");
  const montrer = (e) => {
    const cible = e.target.closest?.("[data-bulle]");
    bulle.classList.toggle("visible", !!cible);
    if (!cible) return;
    bulle.textContent = cible.dataset.bulle;
    const r = cible.getBoundingClientRect();
    const demi = bulle.offsetWidth / 2 + 8;
    bulle.style.left = `${Math.min(innerWidth - demi, Math.max(demi, r.left + r.width / 2))}px`;
    const barre = cible.querySelector?.("i") || cible;
    bulle.style.top = `${barre.getBoundingClientRect().top - 22}px`;
  };
  el.addEventListener("pointerover", montrer);
  el.addEventListener("pointerdown", montrer);
  el.addEventListener("pointerleave", () => bulle.classList.remove("visible"));
  window.addEventListener("scroll", () => bulle.classList.remove("visible"), { passive: true });
}

// Carte qui rejoue les événements un par un, du plus ancien au plus récent. Le
// rythme suit les événements et non le calendrier : pas d'attente devant une
// carte immobile quand plusieurs semaines sont calmes.
function creerFilm() {
  const map = L.map("tb-carte-film", { scrollWheelZoom: false }).setView([14.7167, -17.4677], 10);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const curseur = $("tb-curseur");
  const jouer = $("tb-jouer");
  let points = [];
  let signature = "";
  let minuterie = null;

  function montrer(n, pulser) {
    points.forEach((p, i) => {
      if (i < n === map.hasLayer(p.rond)) return;
      if (i < n) p.rond.addTo(map);
      else p.rond.remove();
    });
    curseur.value = n;
    const dernier = points[n - 1];
    $("tb-date").textContent = dernier
      ? `${new Date(dernier.ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}, ${n} sur ${points.length}`
      : points.length
        ? `0 sur ${points.length}`
        : "Aucun événement";
    if (pulser && dernier && !calme.matches) {
      const onde = L.marker(dernier.rond.getLatLng(), {
        interactive: false,
        icon: L.divIcon({ className: "tb-onde", html: `<i style="--c:${dernier.rond.options.fillColor}"></i>`, iconSize: [0, 0] }),
      }).addTo(map);
      setTimeout(() => onde.remove(), 1400);
    }
  }
  function etatBouton(enLecture) {
    jouer.innerHTML = `<i data-lucide="${enLecture ? "pause" : "play"}"></i><span>${enLecture ? "Pause" : "Rejouer"}</span>`;
  }
  function arreter() {
    clearInterval(minuterie);
    minuterie = null;
    if (jouer.isConnected) etatBouton(false);
  }
  function lire() {
    if (!points.length) return;
    let n = Number(curseur.value);
    if (n >= points.length) n = 0;
    montrer(n);
    etatBouton(true);
    // Entre 2,5 et 20 secondes en tout, selon le nombre d'événements.
    const total = Math.min(20000, Math.max(2500, points.length * 450));
    const parPas = Math.max(1, Math.ceil(points.length / (total / 60)));
    minuterie = setInterval(() => {
      if (!jouer.isConnected || !jouer.offsetParent) return arreter();
      n = Math.min(points.length, n + parPas);
      montrer(n, true);
      if (n === points.length) arreter();
    }, Math.max(60, total / points.length));
  }
  jouer.addEventListener("click", () => (minuterie ? arreter() : lire()));
  curseur.addEventListener("input", () => {
    arreter();
    montrer(Number(curseur.value));
  });

  return {
    arreter,
    charger(ev) {
      const liste = ev.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)).sort((a, b) => heure(a) - heure(b));
      const nouvelle = liste.map((r) => `${r.id}${r.danger}${r.type}`).join();
      map.invalidateSize();
      if (nouvelle === signature && signature) return;
      signature = nouvelle;
      arreter();
      points.forEach((p) => p.rond.remove());
      points = liste.map((r) => ({
        ts: heure(r),
        rond: L.circleMarker([r.lat, r.lng], {
          radius: 8,
          color: "#fff",
          weight: 2,
          fillColor: dangerDe(r).id === "oui" ? "#D62828" : "#1E6091",
          fillOpacity: 1,
        }).bindTooltip(`${libelle(TYPES, r.type)}, ${new Date(heure(r)).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}`),
      }));
      curseur.max = points.length;
      curseur.disabled = jouer.disabled = !points.length;
      if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => p.rond.getLatLng())), { padding: [40, 40], maxZoom: 13, animate: false });
      montrer(points.length);
    },
  };
}

export function attributs(r) {
  const arrondi = (x) => (x === null ? null : Math.round(x * 10) / 10);
  return {
    id: r.id,
    type: libelle(TYPES, r.type),
    personnes_en_danger: dangerDe(r).label,
    statut: STATUTS[r.status]?.label || "",
    date: new Date(heure(r)).toISOString(),
    nb_signalements: 1 + (r.membres?.length || 0),
    precision_m: r.precision ?? null,
    position_manuelle: !!r.positionManuelle,
    caserne: caserneDe(r)?.caserne.name || "",
    caserne_affectee: !!caserneDe(r)?.affectee,
    delai_prise_en_charge_min: arrondi(delaiPrise(r)),
    delai_arrivee_min: arrondi(minutes(r.surplaceLe, heure(r))),
    delai_cloture_min: arrondi(minutes(r.clotureLe, heure(r))),
  };
}

export function versGeoJSON(liste) {
  return {
    type: "FeatureCollection",
    name: "signalements",
    features: liste.map((r) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r.lng, r.lat] },
      properties: attributs(r),
    })),
  };
}

export function versCSV(liste) {
  const lignes = liste.map((r) => ({ ...attributs(r), longitude: r.lng, latitude: r.lat }));
  if (!lignes.length) return "";
  const cles = Object.keys(lignes[0]);
  const champ = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [cles.join(";"), ...lignes.map((l) => cles.map((c) => champ(l[c])).join(";"))].join("\r\n");
}

function exporter(liste, format) {
  const texte = format === "csv" ? "\ufeff" + versCSV(liste) : JSON.stringify(versGeoJSON(liste));
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([texte], { type: format === "csv" ? "text/csv" : "application/geo+json" }));
  lien.download = `signalements_${new Date().toISOString().slice(0, 10)}.${format}`;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}
