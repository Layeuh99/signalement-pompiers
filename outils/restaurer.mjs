// Remet une sauvegarde dans la base Firebase. À lancer sur un PC, jamais en ligne.
//
//   npm install firebase-admin
//   node outils/restaurer.mjs sauvegarde.json cle-service.json            (essai, n'écrit rien)
//   node outils/restaurer.mjs sauvegarde.json cle-service.json --ecrire
//
// La clé de service vient de Firebase > Paramètres du projet > Comptes de service.
// Elle donne tous les droits : ne jamais la mettre dans ce dossier ni l'envoyer.
// Un document déjà présent dans la base n'est jamais remplacé.
import { readFileSync } from "node:fs";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const [fichier, cle, option] = process.argv.slice(2);
const { application, le, donnees } = JSON.parse(readFileSync(fichier, "utf8"));
if (application !== "alerte-secours") throw new Error("Ce fichier n'est pas une sauvegarde d'Alerte Secours.");
// "emulateur" : base d'essai locale (variable FIRESTORE_EMULATOR_HOST).
initializeApp(cle === "emulateur" ? { projectId: process.env.GCLOUD_PROJECT } : { credential: cert(JSON.parse(readFileSync(cle, "utf8"))) });
const db = getFirestore();

const lire = (d) => Object.fromEntries(Object.entries(d).map(([c, v]) => [c, v?.["@heure"] ? Timestamp.fromDate(new Date(v["@heure"])) : v]));
// Le suivi du témoin se déduit du statut du signalement.
donnees.suivi = Object.fromEntries(Object.entries(donnees.reports).map(([id, r]) => [id, { status: r.status, updatedAt: r.updatedAt || r.createdAt }]));

console.log(`Sauvegarde du ${le}. ${option === "--ecrire" ? "Écriture." : "Essai : rien n'est écrit."}`);
for (const [nom, docs] of Object.entries(donnees)) {
  let remis = 0;
  for (const [id, d] of Object.entries(docs)) {
    const ref = db.collection(nom).doc(id);
    if ((await ref.get()).exists) continue;
    if (option === "--ecrire") await ref.create(lire(d));
    remis++;
  }
  console.log(`${nom} : ${remis} à remettre, ${Object.keys(docs).length - remis} déjà présents`);
}
