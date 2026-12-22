// Boutons d'une fiche de signalement, communs à la liste et à la carte.
import { updateReportStatus, deleteReport, groupReports, ungroupReports } from "./reports.js";
import { ouvrirFiche } from "./fiche.js";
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
  // Suppression définitive : confirmation obligatoire, action irréversible.
  surClic(".report-delete", async (b) => {
    if (!confirm("Supprimer définitivement ce signalement ? Cette action est irréversible.")) return;
    if (await tenter(() => deleteReport(b.dataset.reportId), "Erreur lors de la suppression.", "Signalement supprimé.")) apresSuppression?.();
  });
}
