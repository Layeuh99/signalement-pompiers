// Regroupement de plusieurs signalements d'un même événement.
//
// Rien n'est regroupé automatiquement : l'application propose, un pompier
// décide. Le signalement rattaché garde ses données et porte dans "groupe"
// l'identifiant du signalement principal.
import { distanceKm } from "./casernes.js";
import { estClos } from "./constants.js";

const RAYON_KM = 0.3;
const DELAI_MS = 60 * 60 * 1000;

export function heure(r) {
  return r.createdAt?.toMillis ? r.createdAt.toMillis() : Number(r.clientTimestamp) || 0;
}

// Renvoie les signalements à afficher, chacun avec ses rattachés ("membres")
// et une suggestion éventuelle ("proche").
export function organiser(reports) {
  const parId = new Map(reports.map((r) => [r.id, r]));
  const estRattache = (r) => r.groupe && r.groupe !== r.id && parId.has(r.groupe) && !parId.get(r.groupe).groupe;
  const visibles = reports
    .filter((r) => !estRattache(r))
    .map((r) => ({ ...r, membres: reports.filter((m) => m.id !== r.id && m.groupe === r.id && !r.groupe) }));
  visibles.forEach((r) => {
    r.proche = estClos(r) ? null : trouverProche(r, visibles);
  });
  return visibles;
}

// Le plus proche signalement antérieur, encore ouvert, du même type.
function trouverProche(r, liste) {
  let best = null;
  for (const c of liste) {
    if (c.id === r.id || estClos(c) || c.type !== r.type) continue;
    const ecart = heure(r) - heure(c);
    if (ecart < 0 || ecart > DELAI_MS || (ecart === 0 && c.id > r.id)) continue;
    const km = distanceKm(r.lat, r.lng, c.lat, c.lng);
    if (km <= RAYON_KM && (!best || km < best.km)) best = { id: c.id, km, minutes: Math.round(ecart / 60000) };
  }
  return best;
}
