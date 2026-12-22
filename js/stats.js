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
  if (min < 1) return "moins de 1 min";
  return min < 90 ? `${Math.round(min)} min` : `${(min / 60).toFixed(1).replace(".", ",")} h`;
}

function barres(titre, compte) {
  const lignes = Object.entries(compte).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const max = Math.max(1, ...lignes.map((l) => l[1]));
  return `<section><h3>${titre}</h3>${
    lignes
      .map(([nom, n]) => `<div class="stat-row"><span>${escapeHtml(nom)}</span><b>${n}</b><i style="width:${(n / max) * 100}%"></i></div>`)
      .join("") || "<p>Aucune donnée.</p>"
  }</section>`;
}

const compter = (liste, cle) =>
  liste.reduce((acc, r) => {
    const k = cle(r);
    if (k) acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

// evenements : signalements principaux ; tous : signalements reçus.
export function renderStats(el, evenements, tous) {
  const debut = jours ? Date.now() - jours * 864e5 : 0;
  const periode = evenements.filter((r) => heure(r) >= debut);
  const ev = periode.filter((r) => r.status !== "faux");
  const recus = tous.filter((r) => heure(r) >= debut);

  el.innerHTML = `
    <div class="stat-periodes">${PERIODES.map(([j, nom]) => `<button type="button" class="filter-btn ${j === jours ? "active" : ""}" data-jours="${j}">${nom}</button>`).join("")}</div>
    <div class="stat-cles">
      <div><b>${ev.length}</b> événements</div>
      <div><b>${recus.length}</b> signalements reçus</div>
      <div><b>${periode.length - ev.length}</b> fausses alertes</div>
      <div><b>${duree(mediane(ev.map((r) => delaiPrise(r))))}</b> avant prise en charge (médiane)</div>
      <div><b>${duree(mediane(ev.map((r) => minutes(r.surplaceLe, heure(r)))))}</b> avant arrivée sur place (médiane)</div>
    </div>
    <div class="stat-grille">
      ${barres("Par type", compter(ev, (r) => libelle(TYPES, r.type)))}
      ${barres("Personnes en danger", compter(ev, (r) => dangerDe(r).label))}
      ${barres("Par caserne (affectée, sinon la plus proche)", compter(ev, (r) => caserneDe(r)?.caserne.name))}
      ${barres("Par tranche horaire", compter(ev, (r) => tranche(heure(r))))}
    </div>
    <div class="stat-export">
      <p>Export des événements de la période, fausses alertes comprises, sans nom, téléphone, repère, texte ni photo. Le GeoJSON s'ouvre directement dans QGIS (WGS 84).</p>
      <button type="button" class="outline-btn" data-export="geojson">Exporter en GeoJSON</button>
      <button type="button" class="outline-btn" data-export="csv">Exporter en CSV</button>
    </div>`;

  el.querySelectorAll("[data-jours]").forEach((b) =>
    b.addEventListener("click", () => {
      jours = Number(b.dataset.jours);
      renderStats(el, evenements, tous);
    })
  );
  el.querySelectorAll("[data-export]").forEach((b) => b.addEventListener("click", () => exporter(periode, b.dataset.export)));
}

function tranche(ts) {
  const h = Math.floor(new Date(ts).getHours() / 6);
  return ["0 h à 6 h", "6 h à 12 h", "12 h à 18 h", "18 h à 24 h"][h];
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
