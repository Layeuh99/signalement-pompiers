import {
  collection,
  onSnapshot,
  query,
  orderBy,
  doc,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { auth } from "./auth.js";
import { STATUTS, normaliser } from "./constants.js";

const REPORTS_COLLECTION = "reports";
// Copie publique et minimale (statut et heure) qui permet au témoin de suivre
// son signalement sans avoir accès à la collection "reports".
const SUIVI_COLLECTION = "suivi";

// Crée un signalement et son suivi. Retourne l'identifiant.
export async function addReport(report) {
  const ref = doc(collection(db, REPORTS_COLLECTION));
  const batch = writeBatch(db);
  batch.set(ref, { ...report, createdAt: serverTimestamp(), clientTimestamp: Date.now() });
  batch.set(doc(db, SUIVI_COLLECTION, ref.id), { status: "nouveau", updatedAt: serverTimestamp() });
  await batch.commit();
  return ref.id;
}

// Suit le statut d'un signalement, côté témoin. onChange(null) = introuvable.
export function subscribeToSuivi(id, onChange, onError) {
  return onSnapshot(doc(db, SUIVI_COLLECTION, id), (s) => onChange(s.exists() ? s.data() : null), onError);
}

// S'abonne au flux de signalements en temps réel, triés du plus récent au plus ancien.
// Retourne une fonction "unsubscribe" à appeler pour arrêter l'écoute.
export function subscribeToReports(onChange, onError) {
  const q = query(collection(db, REPORTS_COLLECTION), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      onChange(snapshot.docs.map((d) => normaliser({ ...d.data({ serverTimestamps: "estimate" }), id: d.id })));
    },
    (error) => {
      console.error(error);
      onError?.(error);
    }
  );
}

const signature = () => ({ updatedBy: auth.currentUser?.email || "", updatedAt: serverTimestamp() });

// Change le statut d'un signalement et de ceux qui lui sont rattachés. L'heure
// du premier passage à chaque statut sert à calculer les délais.
export async function updateReportStatus(report, status) {
  const batch = writeBatch(db);
  [report, ...(report.membres || [])].forEach((r) => {
    const champs = { status, ...signature() };
    const { champ } = STATUTS[status];
    if (champ && !r[champ]) champs[champ] = serverTimestamp();
    batch.update(doc(db, REPORTS_COLLECTION, r.id), champs);
    batch.set(doc(db, SUIVI_COLLECTION, r.id), { status, updatedAt: serverTimestamp() });
  });
  await batch.commit();
}

// Enregistre la caserne affectée et les observations. Affecter une caserne à un
// nouveau signalement le fait passer au statut "Affecté".
export async function enregistrerFiche(report, { caserne, observations }) {
  const batch = writeBatch(db);
  batch.update(doc(db, REPORTS_COLLECTION, report.id), { caserne, observations, ...signature() });
  await batch.commit();
  if (caserne && report.status === "nouveau") await updateReportStatus(report, "affecte");
}

// Rattache un signalement (et ses propres rattachés) à un signalement
// principal, dont il prend le statut.
export async function groupReports(report, principal) {
  const batch = writeBatch(db);
  [report, ...(report.membres || [])].forEach((r) => {
    batch.update(doc(db, REPORTS_COLLECTION, r.id), { groupe: principal.id, status: principal.status, ...signature() });
    batch.set(doc(db, SUIVI_COLLECTION, r.id), { status: principal.status, updatedAt: serverTimestamp() });
  });
  await batch.commit();
}

export async function ungroupReports(principal) {
  const batch = writeBatch(db);
  principal.membres.forEach((r) => {
    batch.update(doc(db, REPORTS_COLLECTION, r.id), { groupe: "", ...signature() });
  });
  await batch.commit();
}

// Supprime définitivement un signalement et son suivi.
export async function deleteReport(id) {
  const batch = writeBatch(db);
  batch.delete(doc(db, REPORTS_COLLECTION, id));
  batch.delete(doc(db, SUIVI_COLLECTION, id));
  await batch.commit();
}
