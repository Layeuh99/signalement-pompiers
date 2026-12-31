import {
  collection,
  onSnapshot,
  query,
  where,
  getDoc,
  Timestamp,
  orderBy,
  doc,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { auth } from "./auth.js";
import { STATUTS, normaliser } from "./constants.js";

const REPORTS_COLLECTION = "reports";
// Copie publique et minimale (statut et heure) qui permet au témoin de suivre
// son signalement sans avoir accès à la collection "reports".
const SUIVI_COLLECTION = "suivi";

// Photos rangées à part, pour ne pas les charger avec la liste.
const PHOTOS_COLLECTION = "photos";

// Crée un signalement, son suivi et sa photo. Retourne l'identifiant.
export async function addReport({ photo, ...report }) {
  const ref = doc(collection(db, REPORTS_COLLECTION));
  const batch = writeBatch(db);
  batch.set(ref, { ...report, photo: null, avecPhoto: !!photo, createdAt: serverTimestamp(), clientTimestamp: Date.now() });
  batch.set(doc(db, SUIVI_COLLECTION, ref.id), { status: "nouveau", updatedAt: serverTimestamp() });
  if (photo) batch.set(doc(db, PHOTOS_COLLECTION, ref.id), { photo });
  await batch.commit();
  return ref.id;
}

export async function chargerPhoto(id) {
  const s = await getDoc(doc(db, PHOTOS_COLLECTION, id));
  return s.exists() ? s.data().photo : null;
}

// Suit le statut d'un signalement, côté témoin. onChange(null) = introuvable.
export function subscribeToSuivi(id, onChange, onError) {
  return onSnapshot(doc(db, SUIVI_COLLECTION, id), (s) => onChange(s.exists() ? s.data() : null), onError);
}

// Statuts d'une alerte encore ouverte ("encours" : ancien nom de "affecte").
const OUVERTS = ["nouveau", "affecte", "enroute", "surplace", "encours"];

// Un identifiant normal ne contient que des lettres et des chiffres. Il est écrit
// dans la page : tout autre signalement est un piège, on ne l'affiche pas.
const identifiantSain = (d) => /^[A-Za-z0-9_-]{1,40}$/.test(d.id);

// Écoute en temps réel les signalements récents et toutes les alertes encore
// ouvertes, même anciennes, du plus récent au plus ancien.
// jours : ancienneté maximale, 0 pour tout recevoir.
// Retourne une fonction "unsubscribe" à appeler pour arrêter l'écoute.
export function subscribeToReports(jours, onChange, onError) {
  const base = collection(db, REPORTS_COLLECTION);
  const requetes = jours
    ? [
        query(base, where("createdAt", ">=", Timestamp.fromMillis(Date.now() - jours * 864e5)), orderBy("createdAt", "desc")),
        query(base, where("status", "in", OUVERTS)),
      ]
    : [query(base, orderBy("createdAt", "desc"))];
  const recus = requetes.map(() => null);
  let arrets = [];
  const arreter = () => arrets.forEach((f) => f());
  arrets = requetes.map((q, i) =>
    onSnapshot(
      q,
      (snapshot) => {
        recus[i] = snapshot.docs.filter(identifiantSain).map((d) => normaliser({ ...d.data({ serverTimestamps: "estimate" }), id: d.id }));
        if (recus.includes(null)) return;
        // Une alerte récente et ouverte arrive par les deux requêtes. La première
        // liste passe en dernier : c'est elle qui l'emporte.
        const parId = new Map([...recus].reverse().flat().map((r) => [r.id, r]));
        onChange([...parId.values()].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
      },
      (error) => {
        console.error(error);
        arreter();
        onError?.(error);
      }
    )
  );
  return arreter;
}

// Qui a le droit d'arrêter l'alarme signe qu'il a vu l'alerte, soit par le bouton
// du bandeau, soit en traitant le signalement. auteur() renvoie son nom, ou null.
let auteurVue = () => null;
export const definirAuteurVue = (fn) => (auteurVue = fn);
const vue = (r) => {
  const nom = r.vuLe ? null : auteurVue();
  return nom === null ? {} : { vuPar: auth.currentUser?.email || "", vuNom: nom, vuLe: serverTimestamp() };
};

export async function marquerVues(reports) {
  for (let i = 0; i < reports.length; i += 100) {
    const batch = writeBatch(db);
    reports.slice(i, i + 100).forEach((r) => batch.update(doc(db, REPORTS_COLLECTION, r.id), { ...vue(r), ...signature() }));
    await batch.commit();
  }
}

const signature = () => ({ updatedBy: auth.currentUser?.email || "", updatedAt: serverTimestamp() });

// Change le statut d'un signalement et de ceux qui lui sont rattachés. L'heure
// du premier passage à chaque statut sert à calculer les délais.
export async function updateReportStatus(report, status) {
  const batch = writeBatch(db);
  [report, ...(report.membres || [])].forEach((r) => {
    const champs = { status, ...vue(r), ...signature() };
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
  batch.update(doc(db, REPORTS_COLLECTION, report.id), { caserne, observations, ...vue(report), ...signature() });
  await batch.commit();
  if (caserne && report.status === "nouveau") await updateReportStatus({ ...report, vuLe: report.vuLe || auteurVue() !== null }, "affecte");
}

// Rattache un signalement (et ses propres rattachés) à un signalement
// principal, dont il prend le statut.
export async function groupReports(report, principal) {
  const batch = writeBatch(db);
  [report, ...(report.membres || [])].forEach((r) => {
    batch.update(doc(db, REPORTS_COLLECTION, r.id), { groupe: principal.id, status: principal.status, ...vue(r), ...signature() });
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

// Met à la corbeille (ou en ressort) un signalement et ses rattachés.
export async function mettreCorbeille(report, corbeille) {
  const batch = writeBatch(db);
  [report, ...(report.membres || [])].forEach((r) => {
    batch.update(doc(db, REPORTS_COLLECTION, r.id), {
      corbeille,
      corbeillePar: auth.currentUser?.email || "",
      corbeilleLe: serverTimestamp(),
      ...vue(r),
      ...signature(),
    });
  });
  await batch.commit();
}

// Efface pour de bon des signalements de la corbeille, avec leur suivi et leur
// photo. Réservé à l'administrateur. Par paquets : un envoi est limité.
export async function effacerReports(reports) {
  const ids = reports.flatMap((r) => [r, ...(r.membres || [])]).map((r) => r.id);
  for (let i = 0; i < ids.length; i += 100) {
    const batch = writeBatch(db);
    ids.slice(i, i + 100).forEach((id) => {
      [REPORTS_COLLECTION, SUIVI_COLLECTION, PHOTOS_COLLECTION].forEach((c) => batch.delete(doc(db, c, id)));
    });
    await batch.commit();
  }
}
