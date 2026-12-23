import { TYPES, STATUTS, dangerDe, estClos } from "./constants.js";
import { timeAgo, escapeHtml } from "./utils.js";
import { blocPhoto } from "./photos.js";
import { caserneDe, nomCaserne } from "./casernes.js";
import { fetchRoute, trafficLabel } from "./routing.js";

// Rendu HTML d'un signalement, partagé entre la liste (pompier.js) et les
// popups de la carte (map.js) pour garder un seul format et un seul jeu
// de boutons de changement de statut et d'itinéraire.
// admin : montre l'effacement définitif dans la corbeille.
export function renderReportCard(r, { admin = false } = {}) {
  const typeInfo = TYPES.find((t) => t.id === r.type) || TYPES[TYPES.length - 1];
  const statutInfo = STATUTS[r.status] || STATUTS.nouveau;
  const dangerInfo = dangerDe(r);
  // Heure du serveur en priorité : celle du téléphone peut être fausse.
  const ts = r.createdAt?.toMillis ? r.createdAt.toMillis() : Number(r.clientTimestamp) || Date.now();
  const near = caserneDe(r);
  const maps = (extra = "") =>
    `https://www.google.com/maps/dir/?api=1&travelmode=driving${extra}&destination=${Number(r.lat)},${Number(r.lng)}`;
  const tel = String(r.telephone || "").replace(/[^\d+]/g, "");

  const statusButtons = Object.entries(STATUTS)
    .map(
      ([key, val]) => `
      <button
        class="status-btn"
        data-id="${r.id}"
        data-status="${key}"
        style="color:${r.status === key ? val.color : "#5B5F66"}; background:${r.status === key ? val.color + "10" : "transparent"}"
      >${val.label}</button>`
    )
    .join("");

  const corbeille = r.corbeille
    ? `<div class="groupe-box">Mis à la corbeille par ${escapeHtml(r.corbeillePar || "un pompier")}${r.corbeilleLe?.toMillis ? ", " + timeAgo(r.corbeilleLe.toMillis()) : ""}.
        <button type="button" class="report-restaurer" data-report-id="${r.id}">Restaurer</button></div>`
    : "";
  if (corbeille) {
    return `
    <div class="report-card report-carte-corbeille">
      <div class="report-head">
        <div class="report-type">
          <div class="type-icon" style="background:${typeInfo.color}1a;color:${typeInfo.color}"><i data-lucide="${typeInfo.icon}"></i></div>
          <div>
            <div class="report-type-name">${escapeHtml(typeInfo.label)}</div>
            <div class="report-time"><i data-lucide="clock"></i> ${timeAgo(ts)}</div>
          </div>
        </div>
      </div>
      ${corbeille}
      ${r.repere ? `<div class="report-contact"><b>Repère :</b> ${escapeHtml(r.repere)}</div>` : ""}
      ${r.description ? `<p class="report-desc">${escapeHtml(r.description)}</p>` : ""}
      ${blocPhoto(r)}
      ${r.nomTemoin || r.telephone ? `<div class="report-contact">${escapeHtml(r.nomTemoin || "Témoin anonyme")}${r.telephone ? `, ${escapeHtml(r.telephone)}` : ""}</div>` : ""}
      ${admin ? `<button type="button" class="report-effacer" data-report-id="${r.id}"><i data-lucide="trash-2"></i> Effacer définitivement</button>` : ""}
    </div>`;
  }

  return `
    <div class="report-card ${dangerInfo.id === "oui" && !estClos(r) ? "report-grave" : ""}">
      <div class="report-head">
        <div class="report-type">
          <div class="type-icon" style="background:${typeInfo.color}1a;color:${typeInfo.color}"><i data-lucide="${typeInfo.icon}"></i></div>
          <div>
            <div class="report-type-name">${escapeHtml(typeInfo.label)}</div>
            <div class="report-time"><i data-lucide="clock"></i> ${timeAgo(ts)}</div>
          </div>
        </div>
        <span class="badge" style="background:${statutInfo.color}1a;color:${statutInfo.color};border:1px solid ${statutInfo.color}55">${statutInfo.label}</span>
      </div>

      ${
        r.proche
          ? `<div class="groupe-box">Peut-être le même événement qu'un signalement reçu ${r.proche.minutes < 1 ? "au même moment" : `${r.proche.minutes} min plus tôt`}, à ${Math.round(r.proche.km * 1000)} m.
        <button type="button" class="report-group" data-report-id="${r.id}" data-principal="${r.proche.id}">Regrouper</button></div>`
          : ""
      }
      ${
        r.membres?.length
          ? `<div class="groupe-box"><b>${r.membres.length + 1} signalements regroupés</b>${r.membres
              .map((m) => `<div>${escapeHtml(m.description || "Sans description")}${m.telephone ? ", " + escapeHtml(m.telephone) : ""}</div>`)
              .join("")}
        <button type="button" class="report-ungroup" data-report-id="${r.id}">Séparer</button></div>`
          : ""
      }

      <div class="badge-row">
        <span class="badge" style="background:${dangerInfo.color}1a;color:${dangerInfo.color};border:1px solid ${dangerInfo.color}55">${dangerInfo.fiche}</span>
      </div>

      ${r.repere ? `<div class="report-contact"><b>Repère :</b> ${escapeHtml(r.repere)}</div>` : ""}

      ${r.description ? `<p class="report-desc">${escapeHtml(r.description)}</p>` : ""}

      ${blocPhoto(r)}

      ${
        r.nomTemoin || r.telephone
          ? `<div class="report-contact">${escapeHtml(r.nomTemoin || "Témoin anonyme")}${r.telephone ? `, <a href="tel:${tel}">${escapeHtml(r.telephone)}</a>` : ""}</div>`
          : ""
      }

      <a class="report-map" href="${maps("&dir_action=navigate")}" target="_blank" rel="noopener noreferrer">
        <i data-lucide="navigation"></i> Y aller avec Google Maps
      </a>
      <p class="report-depart">Départ : votre position actuelle</p>

      ${
        near
          ? `
      <div class="report-caserne">
        <div class="report-caserne-name"><i data-lucide="siren"></i> ${near.affectee ? "Caserne affectée" : "Caserne la plus proche"} : ${escapeHtml(nomCaserne(near.caserne))} <span class="report-caserne-dist" data-report-id="${r.id}">· calcul de la distance…</span></div>
        <button type="button" class="report-itineraire" data-report-id="${r.id}">
          <i data-lucide="route"></i> Voir l'itinéraire sur la carte
        </button>
        <a class="report-itineraire" target="_blank" rel="noopener noreferrer" href="${maps(`&origin=${near.caserne.lat},${near.caserne.lng}`)}"><i data-lucide="map-pinned"></i> Trajet depuis cette caserne</a>
        ${near.caserne.tel ? `<a class="report-itineraire" href="tel:+221${near.caserne.tel.replace(/ /g, "")}"><i data-lucide="phone"></i> Appeler la caserne : ${near.caserne.tel}</a>` : ""}
      </div>`
          : ""
      }

      ${r.vuLe ? `<div class="report-contact">Alerte vue par ${escapeHtml(r.vuNom || r.vuPar)}${r.vuLe.toMillis ? ", " + timeAgo(r.vuLe.toMillis()) : ""}</div>` : ""}
      ${r.updatedBy ? `<div class="report-contact">Dernier changement : ${escapeHtml(r.updatedBy)}${r.updatedAt?.toMillis ? ", " + timeAgo(r.updatedAt.toMillis()) : ""}</div>` : ""}

      ${r.observations ? `<div class="report-contact"><b>Observations :</b> ${escapeHtml(r.observations)}</div>` : ""}
      <button type="button" class="report-fiche" data-report-id="${r.id}"><i data-lucide="clipboard-pen"></i> Fiche d'intervention</button>

      <div class="status-row">${statusButtons}</div>

      <button type="button" class="report-open-map" data-report-id="${r.id}">
        <i data-lucide="map"></i> Ouvrir sur la carte
      </button>

      <button type="button" class="report-delete" data-report-id="${r.id}">
        <i data-lucide="trash-2"></i> Mettre à la corbeille
      </button>
    </div>
  `;
}

// Remplace le "calcul de la distance…" par la distance/durée routière réelle
// (via OSRM) une fois connue. root = élément contenant le rendu de la carte
// (liste ou popup de la carte).
export async function updateCaserneDistance(root, r) {
  if (!Number.isFinite(r.lat) || !Number.isFinite(r.lng)) return;
  const near = caserneDe(r);
  if (!near) return;

  const info = await fetchRoute(near.caserne, r);
  if (!info) return;

  root.querySelectorAll(`.report-caserne-dist[data-report-id="${r.id}"]`).forEach((el) => {
    el.textContent = `· ${info.distanceKm.toFixed(1)} km en voiture · ${info.minutes} min · ${trafficLabel(info)}`;
  });
}