// Statistiques du poste de commandement et export pour un SIG.
import { TYPES, STATUTS, dangerDe } from "./constants.js";
import { iconeType, TRIANGLE } from "./icones.js";
import { CASERNES, caserneDe } from "./casernes.js";
import { escapeHtml, timeAgo } from "./utils.js";
import { heure, parGravite } from "./groupes.js";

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
  if (min === null) return "–";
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
// Affiche un texte dont chaque chiffre tourne jusqu'à sa valeur. Si le nombre
// de chiffres ne change pas, seuls ceux qui changent bougent.
const ROULEAU = Array.from({ length: 10 }, (_, n) => `<span>${n}</span>`).join("");

function rouler(el, texte, depuisZero = false) {
  texte = String(texte);
  if (el.dataset.texte === texte && !depuisZero) return;
  const forme = texte.replace(/\d/g, "0");
  if (forme !== el.dataset.forme) {
    el.innerHTML = [...texte].map((c) => (/\d/.test(c) ? `<i class="tb-chiffre"><span>${ROULEAU}</span></i>` : `<i>${c === " " ? "&nbsp;" : escapeHtml(c)}</i>`)).join("");
    el.setAttribute("role", "img");
    el.dataset.forme = forme;
    depuisZero = true;
  }
  el.dataset.texte = texte;
  el.setAttribute("aria-label", texte);
  const colonnes = [...el.querySelectorAll(".tb-chiffre > span")];
  if (depuisZero) {
    colonnes.forEach((c) => c.style.cssText = "transition: none");
    void el.offsetHeight;
  }
  const chiffres = texte.match(/\d/g) || [];
  colonnes.forEach((c, i) => (c.style.cssText = `transform: translateY(${-chiffres[i]}em); transition-delay: ${i * 60}ms`));
}

// ---------- Tableau de bord ----------

const ETAPES = ["nouveau", "affecte", "enroute", "surplace"];
const DANGERS_BARRE = [
  { id: "oui", label: "Oui", color: "#D62828" },
  { id: "non", label: "Non", color: "#1E6091" },
  { id: "nsp", label: "Je ne sais pas", color: "#7C8691" },
];

const SECTIONS = [
  { id: "ensemble", nom: "Ensemble", icone: "layout-dashboard", titre: "Situation", accent: "des secours" },
  { id: "film", nom: "Carte", icone: "map", titre: "Les événements", accent: "dans l'ordre" },
  { id: "casernes", nom: "Casernes", icone: "siren", titre: "Activité", accent: "par caserne" },
  { id: "rapport", nom: "Rapport", icone: "file-down", titre: "Chiffres", accent: "et export" },
];
let section = "ensemble";

const carte = (id, titre, classe = "", contenu = "") =>
  `<section class="tb-carte ${classe}"><h3>${titre}</h3>${contenu}<div id="${id}"></div></section>`;
const cle = (id, icone, nom, mini = "") =>
  `<section class="tb-carte tb-cle"><h3><i data-lucide="${icone}"></i>${nom}</h3><div class="tb-valeur"><b id="${id}"></b>${mini}</div><small id="${id}-note"></small></section>`;

const SQUELETTE = `<div class="tb-scene"><div class="tb-fond">
  <nav class="tb-rail" aria-label="Sections du tableau de bord"><span class="tb-curseur-rail"></span>${SECTIONS.map(
    (x) => `<button type="button" data-section="${x.id}" aria-label="${x.nom}"><i data-lucide="${x.icone}"></i><span>${x.nom}</span></button>`
  ).join("")}</nav>
  <div class="tb-corps">
    <header class="tb-entete">
      <div><p class="tb-puce" id="tb-puce"></p><h2 id="tb-titre"></h2></div>
      <div class="tb-periodes" id="tb-periodes" role="group" aria-label="Période">${PERIODES.map(([j, nom]) => `<button type="button" data-jours="${j}">${nom}</button>`).join("")}</div>
    </header>
    <div class="tb-section tb-ensemble" data-page="ensemble">
      <div class="tb-cles">
        ${cle("k-ev", "bell-ring", "Événements", '<div class="tb-mini" id="m-ev" aria-hidden="true"></div>')}
        ${cle("k-ouverts", "flame", "À traiter ou en cours", '<div class="tb-mini" id="m-ouverts" aria-hidden="true"></div>')}
        ${cle("k-prise", "timer", "Prise en charge")}
        ${cle("k-arrivee", "truck", "Arrivée sur place")}
      </div>
      <aside class="tb-veille" id="tb-veille" aria-label="Alertes ouvertes"></aside>
      ${carte("g-temps", "Événements dans le temps", "tb-temps")}
      ${carte("g-danger", "Personnes blessées ou en danger", "tb-c-danger")}
      ${carte("g-type", "Par type", "tb-c-type")}
      ${carte("g-heure", "Par heure de la journée", "tb-c-heure")}
    </div>
    <div class="tb-section" data-page="film">
      <section class="tb-carte" id="tb-film">
        <div class="tb-legende"><span><i style="background:#D62828"></i>Personnes en danger</span><span><i style="background:#1E6091"></i>Autres événements</span></div>
        <div id="tb-carte-film"></div>
        <div class="tb-lecture">
          <button type="button" id="tb-jouer"><i data-lucide="play"></i><span>Rejouer</span></button>
          <input type="range" id="tb-curseur" min="0" value="0" aria-label="Avancement" />
          <output id="tb-date"></output>
        </div>
      </section>
    </div>
    <div class="tb-section" data-page="casernes">
      <p class="tb-aide" id="c-resume"></p>
      <div class="tb-casernes" id="g-casernes"></div>
    </div>
    <div class="tb-section" data-page="rapport">
      <section class="tb-carte stat-export">
        <h3>Exporter la période</h3>
        <p>Fausses alertes comprises, sans nom, téléphone, repère, texte ni photo. Le GeoJSON s'ouvre directement dans QGIS (WGS 84).</p>
        <button type="button" class="outline-btn" data-export="geojson">Exporter en GeoJSON</button>
        <button type="button" class="outline-btn" data-export="csv">Exporter en CSV</button>
      </section>
      <section class="tb-carte"><div id="tb-tables"></div></section>
    </div>
  </div>
  <div class="tb-bulle" id="tb-bulle" role="status"></div>
</div></div>`;

let donnees = { evenements: [], tous: [] };
let actions = {}; // elargir(jours) charge une période plus longue, ouvrir(id) montre une alerte
let film = null;
const $ = (id) => document.getElementById(id);

// evenements : signalements principaux ; tous : signalements reçus. La page
// n'est construite qu'une fois, puis mise à jour : les animations partent des
// valeurs déjà affichées.
export function renderStats(el, evenements, tous, surActions = {}) {
  actions = surActions;
  donnees = { evenements, tous };
  if (!$("tb-periodes")) {
    el.innerHTML = SQUELETTE;
    film?.arreter();
    film = creerFilm();
    $("tb-periodes").addEventListener("click", (e) => {
      const b = e.target.closest("[data-jours]");
      if (!b) return;
      jours = Number(b.dataset.jours);
      actions.elargir?.(jours);
      actualiser(el);
    });
    el.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => exporter(selection().periode, b.dataset.export)));
    brancherBulle(el);
    el.querySelector(".tb-rail").addEventListener("click", (e) => {
      const b = e.target.closest("[data-section]");
      if (b && b.dataset.section !== section) montrerSection(el, b.dataset.section);
    });
    $("tb-veille").addEventListener("click", (e) => {
      const choix = e.target.closest("[data-veille]");
      if (choix) {
        veille = choix.dataset.veille;
        afficherVeille();
      }
      const b = e.target.closest("[data-ouvrir]");
      if (b) actions.ouvrir?.(b.dataset.ouvrir);
    });
    section = "ensemble";
    montrerSection(el, section);
    // Laisse le navigateur peindre l'état vide, sinon les barres ne poussent pas.
    void el.offsetHeight;
  }
  actualiser(el);
  actions.elargir?.(jours);
}

function selection() {
  const debut = jours ? Date.now() - jours * 864e5 : 0;
  const periode = donnees.evenements.filter((r) => heure(r) >= debut);
  return { periode, ev: periode.filter((r) => r.status !== "faux"), recus: donnees.tous.filter((r) => heure(r) >= debut) };
}

// Appelée quand la page devient visible : le disque clair s'ouvre depuis le
// bouton sur lequel on vient d'appuyer.
export function ouvrirStats(el, bouton) {
  const fond = el.querySelector(".tb-fond");
  if (!fond) return;
  const f = fond.getBoundingClientRect();
  const b = bouton?.getBoundingClientRect() || f;
  fond.style.setProperty("--x", `${b.left + b.width / 2 - f.left}px`);
  fond.style.setProperty("--y", `${b.top + b.height / 2 - f.top}px`);
  fond.classList.remove("ouverture");
  fond.parentElement.classList.add("sombre");
  void fond.offsetWidth;
  fond.classList.add("ouverture");
  setTimeout(() => {
    fond.classList.remove("ouverture");
    fond.parentElement.classList.remove("sombre");
  }, 1100);
  montrerSection(el, section);
}

function montrerSection(el, id) {
  section = id;
  const rang = SECTIONS.findIndex((x) => x.id === id);
  const { titre, accent } = SECTIONS[rang];
  el.querySelector(".tb-rail").style.setProperty("--rang", rang);
  el.querySelectorAll("[data-section]").forEach((b) => b.toggleAttribute("aria-current", b.dataset.section === id));
  el.querySelectorAll("[data-page]").forEach((p) => {
    const visible = p.dataset.page === id;
    p.classList.toggle("hidden", !visible);
    if (!visible) return;
    // Chaque bloc entre avec un léger retard sur le précédent.
    [...p.querySelectorAll(".tb-carte, .tb-veille, .tb-caserne")].forEach((c, i) => c.style.setProperty("--i", Math.min(i, 10)));
    p.classList.remove("entree");
    void p.offsetWidth;
    p.classList.add("entree");
    p.querySelectorAll("[data-texte]").forEach((n) => rouler(n, n.dataset.texte, true));
  });
  let i = 0;
  const lettres = (t) => t.split(" ").map((mot) => `<span>${[...mot].map((c) => `<i style="--i:${i++}">${escapeHtml(c)}</i>`).join("")}</span>`).join(" ");
  const h = $("tb-titre");
  h.setAttribute("aria-label", `${titre} ${accent}`);
  h.innerHTML = `<span aria-hidden="true">${lettres(titre)} <em>${lettres(accent)}</em></span>`;
  if (id === "film") film.cadrer();
}

function actualiser(el) {
  const { periode, ev, recus } = selection();
  el.querySelectorAll("[data-jours]").forEach((b) => {
    const actif = Number(b.dataset.jours) === jours;
    b.classList.toggle("active", actif);
    b.setAttribute("aria-pressed", actif);
  });

  const s = (n) => (n > 1 ? "s" : "");
  const ouverts = ev.filter((r) => ETAPES.includes(r.status));
  const faux = periode.length - ev.length;
  rouler($("k-ev"), ev.length);
  $("k-ev-note").textContent = `${recus.length} signalement${s(recus.length)} reçu${s(recus.length)}, ${faux} fausse${s(faux)} alerte${s(faux)}`;
  rouler($("k-ouverts"), ouverts.length);
  const nouveaux = ouverts.filter((r) => r.status === "nouveau").length;
  $("k-ouverts-note").textContent = nouveaux ? `dont ${nouveaux} pas encore pris en charge` : "Aucun en attente";
  [["k-prise", ev.map((r) => delaiPrise(r))], ["k-arrivee", ev.map((r) => minutes(r.surplaceLe, heure(r)))]].forEach(([id, v]) => {
    const n = v.filter((x) => Number.isFinite(x) && x >= 0).length;
    rouler($(id), duree(mediane(v)));
    $(`${id}-note`).textContent = n ? `Délai médian, sur ${n} événement${s(n)}` : "Pas encore mesuré";
  });

  const temps = parPeriode(ev);
  const heures = Array.from({ length: 24 }, (_, h) => ({ cle: h, nom: `${h} h`, bulle: `De ${h} h à ${h + 1} h`, n: 0 }));
  ev.forEach((r) => heures[new Date(heure(r)).getHours()].n++);
  const types = trier(compter(ev, (r) => libelle(TYPES, r.type)));
  const casernes = trier(compter(ev, (r) => caserneDe(r)?.caserne.name));

  courbeMini($("m-ev"), temps.map((x) => x.n));
  const parEtape = compter(ouverts, (r) => r.status);
  barresMini($("m-ouverts"), ETAPES.map((id) => ({ n: parEtape[id] || 0, c: STATUTS[id].color, nom: STATUTS[id].label })));
  colonnes($("g-temps"), temps);
  cadran($("g-heure"), heures);
  barres($("g-type"), types);
  danger($("g-danger"), ev);
  fichesCasernes($("g-casernes"), ev);
  film.charger(ev);
  afficherVeille();

  const table = (titre, lignes) =>
    `<table><caption>${titre}</caption><tbody>${lignes.filter((l) => l.n).map((l) => `<tr><th scope="row">${escapeHtml(l.bulle || l.nom)}</th><td>${l.n}</td></tr>`).join("") || "<tr><td>Aucune donnée</td></tr>"}</tbody></table>`;
  $("tb-tables").innerHTML = table("Dans le temps", temps) + table("Par heure", heures) + table("Par type", types) + table("Par caserne", casernes);
}

// ---------- Alertes ouvertes ----------

// Toutes les alertes ouvertes chargées, quelle que soit la période affichée.
let veille = null;

function afficherVeille() {
  const ouvertes = donnees.evenements.filter((r) => ETAPES.includes(r.status)).sort(parGravite);
  const nouvelles = ouvertes.filter((r) => r.status === "nouveau").length;
  const graves = ouvertes.filter((r) => dangerDe(r).id === "oui").length;
  const puce = $("tb-puce");
  puce.classList.toggle("vif", nouvelles + graves > 0);
  puce.innerHTML = `<i></i>${ouvertes.length ? `${ouvertes.length} alerte${ouvertes.length > 1 ? "s" : ""} ouverte${ouvertes.length > 1 ? "s" : ""}${graves ? `, ${graves} avec personnes en danger` : nouvelles ? `, ${nouvelles} à traiter` : ""}` : "Aucune alerte ouverte"}`;

  const el = $("tb-veille");
  const r = ouvertes.find((x) => x.id === veille) || ouvertes[0];
  if (!r) {
    el.innerHTML = `<div class="tb-veille-tete"><h3>En ce moment</h3></div><p class="tb-veille-vide"><i data-lucide="shield-check"></i>Aucune alerte ouverte.</p>`;
    return;
  }
  const type = TYPES.find((t) => t.id === r.type) || TYPES.at(-1);
  const near = caserneDe(r);
  const etape = ETAPES.indexOf(r.status);
  const onglets = ouvertes.slice(0, 4);
  if (!onglets.includes(r)) onglets[onglets.length - 1] = r;
  el.innerHTML = `
    <div class="tb-veille-tete"><h3>En ce moment</h3>
      ${onglets.length > 1 ? `<div class="tb-onglets">${onglets.map((x) => `<button type="button" data-veille="${x.id}" aria-pressed="${x === r}" aria-label="${escapeHtml(libelle(TYPES, x.type) || "Urgence")}, ${timeAgo(heure(x))}">${iconeType(x.type)}</button>`).join("")}</div>` : ""}
    </div>
    <div class="tb-alerte ${r.status === "nouveau" ? "vif" : ""}">
      <span class="tb-pastille" style="--c:${type.color}">${iconeType(type.id)}</span>
      <div><b>${escapeHtml(type.label)}</b><span>${timeAgo(heure(r))}</span></div>
    </div>
    <p class="tb-danger-texte ${dangerDe(r).id}">${dangerDe(r).id === "oui" ? TRIANGLE : ""}${dangerDe(r).fiche}</p>
    ${r.repere || r.description ? `<p class="tb-texte">${escapeHtml(r.repere || r.description)}</p>` : ""}
    <ol class="tb-piste">${ETAPES.map((id, i) => `<li class="${i <= etape ? "fait" : ""} ${i === etape ? "actuel" : ""}">${STATUTS[id].label}</li>`).join("")}</ol>
    ${near ? `<p class="tb-proche"><i data-lucide="siren"></i><span>${near.affectee ? "Caserne affectée" : "Caserne la plus proche"}<b>${escapeHtml(near.caserne.name)}</b></span></p>` : ""}
    <button type="button" class="tb-ouvrir" data-ouvrir="${r.id}">Voir l'alerte sur la carte <i data-lucide="arrow-right"></i></button>`;
}

// ---------- Petits graphiques ----------

function courbeMini(el, valeurs) {
  const max = Math.max(1, ...valeurs);
  const pts = valeurs.map((v, i) => [(i / Math.max(1, valeurs.length - 1)) * 96 + 2, 34 - (v / max) * 28]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  if (el.dataset.d === d) return;
  el.dataset.d = d;
  el.innerHTML = `<svg viewBox="0 0 100 40" preserveAspectRatio="none"><path class="aire" d="${d}L98 40L2 40Z"/><path class="trait" pathLength="1" d="${d}"/></svg>`;
}

function barresMini(el, liste) {
  const max = Math.max(1, ...liste.map((x) => x.n));
  el.innerHTML = `<div class="tb-mini-barres">${liste.map((x, i) => `<i style="--i:${i};background:${x.n ? x.c : "var(--border)"};height:${x.n ? 14 + (x.n / max) * 86 : 8}%" data-bulle="${x.nom} : ${x.n}"></i>`).join("")}</div>`;
}

// Cadran de 24 heures : minuit en haut, midi en bas.
function cadran(el, heures) {
  const max = Math.max(0, ...heures.map((x) => x.n));
  el.className = `tb-cadran ${max ? "" : "tb-vide"}`;
  const pic = heures.find((x) => x.n === max);
  const cle = heures.map((x) => x.n).join();
  if (!max || el.dataset.cle === cle) return;
  el.dataset.cle = cle;
  const R = 62;
  el.innerHTML = `<svg viewBox="-130 -124 260 248" aria-hidden="true">${heures
    .map((x, h) => {
      const l = 8 + (x.n / max) * 34;
      return `<g transform="rotate(${h * 15 + 7.5})" data-bulle="${x.bulle} : ${x.n} événement${x.n > 1 ? "s" : ""}"><rect x="-8" y="${-R - 44}" width="16" height="46" fill="transparent"/><line x1="0" x2="0" y1="${-R}" y2="${-R - l}" class="${x.n ? "plein" : ""}" style="--i:${h}" pathLength="1"/></g>`;
    })
    .join("")}<text y="${-R - 50}">0 h</text><text x="${R + 53}" y="4">6 h</text><text y="${R + 60}">12 h</text><text x="${-R - 53}" y="4">18 h</text><text class="grand" y="4">${pic.nom}</text><text y="24">heure de pointe</text></svg>`;
}

const anneau = (parts, total, rayon, epais) => {
  const C = 2 * Math.PI * rayon;
  let debut = 0;
  return parts
    .filter((p) => p.n)
    .map((p) => {
      const l = (p.n / total) * C;
      const trou = parts.filter((x) => x.n).length > 1 ? 3 : 0;
      const arc = `<circle r="${rayon}" fill="none" stroke="${p.color}" stroke-width="${epais}" style="--l:${Math.max(1, l - trou)};--c:${C};--d:${-debut}" ${p.bulle ? `data-bulle="${p.bulle}"` : ""}/>`;
      debut += l;
      return arc;
    })
    .join("");
};

function fichesCasernes(el, ev) {
  const groupes = new Map();
  ev.forEach((r) => {
    const c = caserneDe(r)?.caserne;
    if (c) groupes.set(c.id, [...(groupes.get(c.id) || []), r]);
  });
  const liste = [...groupes].map(([id, l]) => {
    const ouverts = l.filter((r) => ETAPES.includes(r.status));
    return { c: CASERNES.find((x) => x.id === id), l, ouverts, graves: ouverts.filter((r) => dangerDe(r).id === "oui").length };
  });
  // En haut, les casernes qui ont des personnes en danger en ce moment.
  liste.sort((a, b) => b.graves - a.graves || b.ouverts.length - a.ouverts.length || b.l.length - a.l.length);
  $("c-resume").textContent = liste.length
    ? `${liste.length} caserne${liste.length > 1 ? "s" : ""} concernée${liste.length > 1 ? "s" : ""} sur ${CASERNES.length}. Un événement compte pour la caserne affectée, sinon pour la plus proche. « Avec danger » compte les alertes ouvertes de la période. Le délai médian va jusqu’à la prise en charge.`
    : "Aucun événement sur cette période.";
  el.innerHTML = liste
    .map(({ c, l, ouverts, graves }, i) => {
      const clos = l.length - ouverts.length;
      const part = Math.round((clos / l.length) * 100);
      const prise = mediane(l.map((r) => delaiPrise(r)));
      return `<section class="tb-caserne ${graves ? "grave" : ""}" style="--i:${Math.min(i, 10)}"><h3>${escapeHtml(c.name)}</h3>${c.approx ? "<small>Position approximative</small>" : ""}
        <div><svg viewBox="-34 -34 68 68" role="img" aria-label="${part} % clôturés"><circle r="28" fill="none" class="tb-piste-rond" stroke-width="8"/>${clos ? anneau([{ n: clos, color: "#1E6091" }, { n: l.length - clos, color: "transparent" }], l.length, 28, 8) : ""}<text y="2">${part} %</text><text class="petit" y="13">clôturés</text></svg>
        <dl><dt>Événements</dt><dd>${l.length}</dd><dt>En cours</dt><dd>${l.length - clos}</dd><dt>Avec danger</dt><dd class="${graves ? "rouge" : ""}">${graves}</dd><dt>Délai médian</dt><dd>${duree(prise)}</dd></dl></div></section>`;
    })
    .join("");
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
      n.children[1].style.height = `${max ? (x.n / max) * 150 : 0}px`;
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
      rouler(n.children[1], x.n);
      n.querySelector("u").style.width = `${(x.n / max) * 100}%`;
    }
  );
}

function danger(el, ev) {
  const n = compter(ev, (r) => dangerDe(r).id);
  el.className = `tb-danger ${ev.length ? "" : "tb-vide"}`;
  const cle = DANGERS_BARRE.map((d) => n[d.id] || 0).join();
  if (el.dataset.cle === cle) return;
  el.dataset.cle = cle;
  const parts = DANGERS_BARRE.map((d) => ({ ...d, n: n[d.id] || 0, bulle: `${d.label} : ${n[d.id] || 0} sur ${ev.length}` }));
  el.innerHTML = `<svg viewBox="-70 -70 140 140" aria-hidden="true"><circle r="56" fill="none" class="tb-piste-rond" stroke-width="14"/>${ev.length ? anneau(parts, ev.length, 56, 14) : ""}<text class="grand" y="6">${n.oui || 0}</text><text y="24">avec danger</text></svg>
    <ul>${parts.map((d) => `<li><i style="background:${d.color}"></i><span>${d.label}</span><b>${d.n}</b></li>`).join("")}</ul>`;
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
    const barre = cible.querySelector?.("i, line") || cible;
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
    className: "plan",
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

  // Une carte cachée n'a pas de taille : le cadrage attend qu'elle soit visible.
  function cadrer() {
    map.invalidateSize();
    if (points.length && map.getSize().x) map.fitBounds(L.latLngBounds(points.map((p) => p.rond.getLatLng())), { padding: [40, 40], maxZoom: 13, animate: false });
  }

  return {
    arreter,
    cadrer,
    charger(ev) {
      const liste = ev.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)).sort((a, b) => heure(a) - heure(b));
      const nouvelle = liste.map((r) => `${r.id}${dangerDe(r).id}${r.type}`).join();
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
      cadrer();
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
