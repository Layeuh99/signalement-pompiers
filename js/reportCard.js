import { TYPES, STATUTS, dangerDe, estClos } from "./constants.js";
import { iconeType, TRIANGLE } from "./icones.js";
import { timeAgo, escapeHtml } from "./utils.js";
import { blocPhoto } from "./photos.js";
import { caserneDe, nomCaserne } from "./casernes.js";
import { heure } from "./groupes.js";
import { fetchRoute, trafficLabel } from "./routing.js";

// L'étape qui suit chaque statut : c'est le gros bouton de l'alerte.
const SUITE = {
  nouveau: ["affecte", "Prendre en charge", "hand-helping"],
  affecte: ["enroute", "Départ des secours", "truck"],
  enroute: ["surplace", "Arrivé sur place", "map-pin-check"],
  surplace: ["cloture", "Clôturer l'intervention", "check-check"],
};
const ETAPES = ["nouveau", "affecte", "enroute", "surplace"];

// Heure exacte plutôt que « il y a 3 min » : le texte ne change pas à chaque
// mise à jour, et l'alerte n'est pas redessinée pour rien.
function quand(t) {
  if (!t?.toDate) return "";
  const d = t.toDate();
  const h = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? ` à ${h}` : ` le ${d.toLocaleDateString("fr-FR")} à ${h}`;
}

// Rendu d'une alerte, partagé entre la liste (pompier.js) et les bulles de la
// carte (map.js). Une ligne courte, puis le détail quand on l'ouvre.
// admin : montre l'effacement définitif dans la corbeille.
// bulle : sur la carte, le détail est toujours ouvert.
export function renderReportCard(r, { admin = false, bulle = false } = {}) {
  const type = TYPES.find((t) => t.id === r.type) || TYPES[TYPES.length - 1];
  const statut = STATUTS[r.status] || STATUTS.nouveau;
  const danger = dangerDe(r);
  const clos = estClos(r);
  const t = heure(r) || Date.now();
  const id = r.id;

  const ligne = `
    <span class="al-icone" style="--c:${type.color}">${iconeType(type.id)}${danger.id === "oui" ? TRIANGLE : ""}</span>
    <span class="al-nom"><b>${escapeHtml(type.label)}</b><small><em class="${danger.id}">${danger.id === "non" ? "Pas de danger signalé" : danger.fiche}</em></small></span>
    <span class="al-droite">${r.corbeille ? "" : `<span class="al-statut ${r.status}">${statut.label}</span>`}<span data-heure="${t}">${timeAgo(t)}</span></span>`;
  const tete = bulle
    ? `<div class="al-tete">${ligne}</div>`
    : `<button type="button" class="al-tete" data-deplier="${id}">${ligne}<i data-lucide="chevron-down" class="al-fleche"></i></button>`;

  const temoin =
    r.nomTemoin || r.telephone
      ? `<p><i data-lucide="user"></i><span>${escapeHtml(r.nomTemoin || "Témoin anonyme")}${r.telephone ? `, ${escapeHtml(r.telephone)}` : ""}</span></p>`
      : "";
  const textes = `
    ${r.repere ? `<p><i data-lucide="map-pin"></i><span>${escapeHtml(r.repere)}</span></p>` : ""}
    ${r.description ? `<p class="report-desc"><i data-lucide="message-square-text"></i><span>${escapeHtml(r.description)}</span></p>` : ""}
    ${temoin}`;

  if (r.corbeille) {
    return enveloppe(
      r,
      `${tete}`,
      `<div class="groupe-box">Mis à la corbeille par ${escapeHtml(r.corbeillePar || "un pompier")}${quand(r.corbeilleLe)}.
        <button type="button" class="report-restaurer" data-report-id="${id}">Restaurer</button></div>
      <div class="al-infos">${textes}</div>
      ${blocPhoto(r)}
      ${admin ? `<button type="button" class="report-effacer" data-report-id="${id}"><i data-lucide="trash-2"></i> Effacer définitivement</button>` : ""}`,
      ""
    );
  }

  const near = caserneDe(r);
  const maps = (extra = "") =>
    `https://www.google.com/maps/dir/?api=1&travelmode=driving${extra}&destination=${Number(r.lat)},${Number(r.lng)}`;
  const tel = String(r.telephone || "").replace(/[^\d+]/g, "");
  const suite = SUITE[r.status];
  const rang = ETAPES.indexOf(r.status);

  const corps = `
    ${rang >= 0 ? `<ol class="al-piste" aria-label="Étape : ${statut.label}">${ETAPES.map((e, i) => `<li class="${i <= rang ? "fait" : ""} ${i === rang ? "actuel" : ""}"></li>`).join("")}</ol>` : ""}
    ${
      r.proche
        ? `<div class="groupe-box">Peut-être le même événement qu'un signalement reçu ${r.proche.minutes < 1 ? "au même moment" : `${r.proche.minutes} min plus tôt`}, à ${Math.round(r.proche.km * 1000)} m.
        <button type="button" class="report-group" data-report-id="${id}" data-principal="${r.proche.id}">Regrouper</button></div>`
        : ""
    }
    <div class="al-infos">
      ${textes}
      ${
        near
          ? `<p class="report-caserne"><i data-lucide="siren"></i><span>${escapeHtml(nomCaserne(near.caserne))}<small>${near.affectee ? "Caserne affectée" : "Caserne la plus proche"} <span class="report-caserne-dist" data-report-id="${id}"></span></small>
        <button type="button" class="report-itineraire" data-report-id="${id}">Voir le trajet sur la carte</button></span></p>`
          : ""
      }
      ${r.observations ? `<p><i data-lucide="clipboard-list"></i><span>${escapeHtml(r.observations)}</span></p>` : ""}
    </div>
    ${blocPhoto(r)}
    ${
      r.membres?.length
        ? `<div class="groupe-box"><b>${r.membres.length + 1} signalements regroupés</b>${r.membres
            .map((m) => `<div>${escapeHtml(m.description || "Sans description")}${m.telephone ? ", " + escapeHtml(m.telephone) : ""}</div>`)
            .join("")}
        <button type="button" class="report-ungroup" data-report-id="${id}">Séparer</button></div>`
        : ""
    }
    ${suite ? `<button type="button" class="status-btn al-suite ${suite[0]}" data-id="${id}" data-status="${suite[0]}"><i data-lucide="${suite[2]}"></i> ${suite[1]}</button>` : ""}
    <div class="al-actions">
      ${tel ? `<a href="tel:${tel}"><i data-lucide="phone"></i>Appeler</a>` : ""}
      <a class="report-map" href="${maps("&dir_action=navigate")}" target="_blank" rel="noopener noreferrer"><i data-lucide="navigation"></i>Y aller</a>
      <button type="button" class="report-fiche" data-report-id="${id}"><i data-lucide="clipboard-pen"></i>Fiche</button>
      <button type="button" class="al-plus" data-plus="${id}" aria-expanded="false"><i data-lucide="ellipsis"></i>Plus</button>
    </div>
    <div class="al-pli al-reste" inert><div>
      <b class="al-titre">Changer le statut</b>
      <div class="status-row">${Object.entries(STATUTS)
        .map(([cle, s]) => `<button type="button" class="status-btn" data-id="${id}" data-status="${cle}" aria-pressed="${r.status === cle}">${s.label}</button>`)
        .join("")}</div>
      ${
        near
          ? `<a class="al-lien" target="_blank" rel="noopener noreferrer" href="${maps(`&origin=${near.caserne.lat},${near.caserne.lng}`)}"><i data-lucide="map-pinned"></i> Trajet depuis cette caserne</a>
        ${near.caserne.tel ? `<a class="al-lien" href="tel:+221${near.caserne.tel.replace(/ /g, "")}"><i data-lucide="phone"></i> Appeler la caserne : ${near.caserne.tel}</a>` : ""}`
          : ""
      }
      <button type="button" class="al-lien report-delete" data-report-id="${id}"><i data-lucide="trash-2"></i> Mettre à la corbeille</button>
      <p class="al-trace">${[
        r.vuLe && `Alerte vue par ${escapeHtml(r.vuNom || r.vuPar)}${quand(r.vuLe)}.`,
        r.updatedBy && `Dernier changement : ${escapeHtml(r.updatedBy)}${quand(r.updatedAt)}.`,
      ]
        .filter(Boolean)
        .join("<br />")}</p>
    </div></div>`;
  return enveloppe(r, tete, corps, `${danger.id} ${clos ? "clos" : ""}`);

  function enveloppe(_, haut, bas, classes) {
    return `<div class="report-card al ${classes} ${bulle ? "bulle ouvert" : ""}">${haut}${
      bulle ? `<div class="al-corps">${bas}</div>` : `<div class="al-pli al-detail" inert><div><div class="al-corps">${bas}</div></div></div>`
    }</div>`;
  }
}

// Bouton « Plus » : actions rares, repliées.
export function basculerPlus(bouton, oui) {
  const reste = bouton.closest(".al-corps").querySelector(".al-reste");
  const ouvert = oui ?? !reste.classList.contains("ouvert");
  reste.classList.toggle("ouvert", ouvert);
  reste.inert = !ouvert;
  bouton.setAttribute("aria-expanded", ouvert);
  return ouvert;
}

// Ajoute la distance et la durée par la route, une fois connues.
// root = élément contenant l'alerte (liste ou bulle de la carte).
export async function updateCaserneDistance(root, r) {
  if (!Number.isFinite(r.lat) || !Number.isFinite(r.lng)) return;
  const near = caserneDe(r);
  if (!near) return;

  const info = await fetchRoute(near.caserne, r);
  if (!info) return;

  root.querySelectorAll(`.report-caserne-dist[data-report-id="${r.id}"]`).forEach((el) => {
    el.textContent = `, ${info.distanceKm.toFixed(1).replace(".", ",")} km, ${info.minutes} min (${trafficLabel(info)})`;
  });
}
