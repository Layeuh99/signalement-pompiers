// Fiche d'intervention : ce que les pompiers ajoutent à un signalement. Elle
// s'ouvre dans une fenêtre à part, car la liste est redessinée à chaque
// nouveau signalement et effacerait une saisie en cours.
import { CASERNES, casernesParDistance, nomCaserne } from "./casernes.js";
import { TYPES } from "./constants.js";
import { enregistrerFiche } from "./reports.js";
import { escapeHtml, showToast } from "./utils.js";

let courant = null;

export function initFiche() {
  const dialogue = document.getElementById("fiche");
  document.getElementById("fiche-fermer").addEventListener("click", () => dialogue.close());
  document.getElementById("fiche-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const bouton = document.getElementById("fiche-enregistrer");
    bouton.disabled = true;
    try {
      await enregistrerFiche(courant, {
        caserne: document.getElementById("fiche-caserne").value,
        observations: document.getElementById("fiche-observations").value.trim(),
      });
      dialogue.close();
      showToast("Fiche enregistrée.");
    } catch (err) {
      console.error(err);
      document.getElementById("fiche-erreur").textContent = "La fiche n'a pas été enregistrée. Vérifiez le réseau et réessayez.";
    } finally {
      bouton.disabled = false;
    }
  });
}

export function ouvrirFiche(r) {
  courant = r;
  const heure = (t) => (t?.toMillis ? new Date(t.toMillis()).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "pas encore");
  document.getElementById("fiche-titre").textContent = TYPES.find((t) => t.id === r.type)?.label || "Intervention";
  document.getElementById("fiche-heures").textContent = `Affecté : ${heure(r.affecteLe)}. Arrivée sur place : ${heure(r.surplaceLe)}.`;
  document.getElementById("fiche-erreur").textContent = "";
  document.getElementById("fiche-caserne").innerHTML =
    '<option value="">Non affectée</option>' +
    casernesParDistance(r.lat, r.lng)
      .map((c) => `<option value="${c.id}">${escapeHtml(nomCaserne(c))}, ${c.km.toFixed(1).replace(".", ",")} km</option>`)
      .join("");
  document.getElementById("fiche-caserne").value = CASERNES.some((c) => c.id === r.caserne) ? r.caserne : "";
  document.getElementById("fiche-observations").value = r.observations || "";
  document.getElementById("fiche").showModal();
}
