// Boutons d'une fiche de signalement, communs à la liste et à la carte.
import { updateReportStatus, mettreCorbeille, effacerReports, groupReports, ungroupReports } from "./reports.js";
import { ouvrirFiche } from "./fiche.js";
import { voirPhoto } from "./photos.js";
import { showToast } from "./utils.js";

async function tenter(action, echec, succes) {
  try {
    await action();
    if (succes) showToast(succes);
    return true;
  } catch (err) {
    console.error(err);
    showToast(echec, "error");
    return false;
  }
}

export function bindReportActions(root, trouver, apresSuppression) {
  const surClic = (selecteur, fn) => root.querySelectorAll(selecteur).forEach((b) => b.addEventListener("click", () => fn(b)));

  surClic(".status-btn", (b) => {
    const r = trouver(b.dataset.id);
    if (r) tenter(() => updateReportStatus(r, b.dataset.status), "Le statut n'a pas été modifié.");
  });
  surClic(".report-fiche", (b) => {
    const r = trouver(b.dataset.reportId);
    if (r) ouvrirFiche(r);
  });
  surClic(".report-group", (b) => {
    const r = trouver(b.dataset.reportId);
    const principal = trouver(b.dataset.principal);
    if (r && principal) tenter(() => groupReports(r, principal), "Le regroupement a échoué.", "Signalements regroupés.");
    else showToast("L'autre signalement n'est pas affiché avec ce filtre. Choisissez « Tous ».");
  });
  surClic(".report-ungroup", (b) => {
    const r = trouver(b.dataset.reportId);
    if (r) tenter(() => ungroupReports(r), "La séparation a échoué.", "Signalements séparés.");
  });
  surClic(".report-voir-photo", voirPhoto);
  // La corbeille se défait d'un appui : pas de confirmation.
  surClic(".report-delete", async (b) => {
    const r = trouver(b.dataset.reportId);
    if (r && (await tenter(() => mettreCorbeille(r, true), "Le signalement n'a pas été mis à la corbeille.", "Signalement mis à la corbeille."))) apresSuppression?.();
  });
  surClic(".report-restaurer", async (b) => {
    const r = trouver(b.dataset.reportId);
    if (r && (await tenter(() => mettreCorbeille(r, false), "Le signalement n'a pas été restauré.", "Signalement restauré."))) apresSuppression?.();
  });
  surClic(".report-effacer", async (b) => {
    const r = trouver(b.dataset.reportId);
    if (r && (await effacer([r]))) apresSuppression?.();
  });
}

// Effacement définitif : confirmation obligatoire, action irréversible.
export async function effacer(reports) {
  const n = reports.reduce((t, r) => t + 1 + (r.membres?.length || 0), 0);
  if (!confirm(`Effacer définitivement ${n > 1 ? `ces ${n} signalements` : "ce signalement"} ? Cette action est irréversible.`)) return false;
  return tenter(() => effacerReports(reports), "L'effacement a échoué.", n > 1 ? `${n} signalements effacés.` : "Signalement effacé.");
}
