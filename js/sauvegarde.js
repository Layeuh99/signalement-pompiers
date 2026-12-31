// Sauvegarde complète, réservée au super admin : un fichier JSON avec les
// signalements, les photos, l'équipe et l'historique des gardes. Il contient des
// noms et des numéros : à garder dans un endroit sûr, jamais dans le dépôt public.
// Pour le remettre dans une base : outils/restaurer.mjs.
import { collection, getDocs, Timestamp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { chargerPhoto } from "./reports.js";
import { showToast } from "./utils.js";

// Une heure Firebase devient { "@heure": "2026-12-31T16:31:00.000Z" }.
const versJson = (d) => Object.fromEntries(Object.entries(d).map(([c, v]) => [c, v instanceof Timestamp ? { "@heure": v.toDate().toISOString() } : v]));

export async function sauvegarder() {
  const bouton = document.getElementById("sauvegarde-btn");
  const etat = document.getElementById("sauvegarde-etat");
  bouton.disabled = true;
  etat.textContent = "Lecture des données…";
  try {
    const donnees = { photos: {} };
    for (const nom of ["reports", "pompiers", "gardes"]) {
      donnees[nom] = Object.fromEntries((await getDocs(collection(db, nom))).docs.map((d) => [d.id, versJson(d.data())]));
    }
    const avecPhoto = Object.keys(donnees.reports).filter((id) => donnees.reports[id].avecPhoto);
    for (const [i, id] of avecPhoto.entries()) {
      etat.textContent = `Photo ${i + 1} sur ${avecPhoto.length}…`;
      const photo = await chargerPhoto(id);
      if (photo) donnees.photos[id] = { photo };
    }
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(new Blob([JSON.stringify({ application: "alerte-secours", le: new Date().toISOString(), donnees })], { type: "application/json" }));
    lien.download = `alerte_secours_sauvegarde_${new Date().toISOString().slice(0, 10)}.json`;
    lien.click();
    setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
    etat.textContent = `${Object.keys(donnees.reports).length} signalements, ${Object.keys(donnees.photos).length} photos enregistrés`;
  } catch (err) {
    console.error(err);
    etat.textContent = "Sauvegarde non faite";
    showToast("La sauvegarde n'a pas pu être faite. Vérifiez le réseau.", "error");
  } finally {
    bouton.disabled = false;
  }
}
