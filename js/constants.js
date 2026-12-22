// Passer à false seulement quand une équipe surveille réellement le poste de
// commandement. Tant que c'est true, le témoin est prévenu qu'il s'agit d'une
// démonstration.
export const MODE_DEMO = true;

export const TYPES = [
  { id: "incendie", label: "Incendie", color: "#C2410C", icon: "flame" },
  { id: "accident", label: "Accident de la route", color: "#D62828", icon: "car-front" },
  { id: "malaise", label: "Personne blessée ou malaise", color: "#7A4CA0", icon: "stethoscope" },
  { id: "inondation", label: "Inondation", color: "#1E6091", icon: "waves" },
  { id: "effondrement", label: "Effondrement de bâtiment", color: "#7C5A3A", icon: "building-2" },
  { id: "gaz", label: "Fuite de gaz", color: "#8A6D00", icon: "wind" },
  { id: "noyade", label: "Noyade", color: "#0F766E", icon: "life-buoy" },
  { id: "autre", label: "Autre urgence", color: "#4A4E54", icon: "triangle-alert" },
];

// « Y a-t-il des personnes blessées ou en danger ? »
export const DANGERS = [
  { id: "oui", label: "Oui", fiche: "Personnes en danger", color: "#D62828" },
  { id: "nsp", label: "Je ne sais pas", fiche: "Danger non précisé", color: "#B45309" },
  { id: "non", label: "Non", fiche: "Pas de personne en danger", color: "#4A4E54" },
];

// "suivi" : étape montrée au témoin. "champ" : heure du premier passage,
// enregistrée par le serveur et utilisée pour calculer les délais.
export const STATUTS = {
  nouveau: { label: "Nouveau", color: "#D62828", suivi: 0 },
  affecte: { label: "Affecté", color: "#B45309", suivi: 1, champ: "affecteLe" },
  enroute: { label: "En route", color: "#1E6091", suivi: 2, champ: "enrouteLe" },
  surplace: { label: "Sur place", color: "#7A4CA0", suivi: 3, champ: "surplaceLe" },
  cloture: { label: "Clôturé", color: "#2E7D32", suivi: 4, champ: "clotureLe" },
  faux: { label: "Fausse alerte", color: "#4A4E54", suivi: 4, champ: "clotureLe" },
};

export const estClos = (r) => r.status === "cloture" || r.status === "faux";
export const estEnCours = (r) => !estClos(r) && r.status !== "nouveau";
// "pire" : réponse la plus grave d'un groupe de signalements (groupes.js).
export const dangerDe = (r) => DANGERS.find((d) => d.id === (r.pire || r.danger)) || DANGERS[1];
// 0 = personnes en danger, 1 = non précisé, 2 = personne en danger.
export const rangDanger = (r) => DANGERS.indexOf(dangerDe(r));

// Signalements enregistrés avant décembre 2026 : anciens statuts et gravité.
const ANCIENS_STATUTS = { encours: "affecte", traite: "cloture" };
const ANCIENNE_GRAVITE = { grave: "oui", moyenne: "nsp", legere: "non" };

export function normaliser(r) {
  const status = ANCIENS_STATUTS[r.status] || r.status;
  return {
    ...r,
    status: STATUTS[status] ? status : "nouveau",
    danger: r.danger || ANCIENNE_GRAVITE[r.gravite] || "nsp",
    affecteLe: r.affecteLe || r.encoursLe || null,
    clotureLe: r.clotureLe || r.traiteLe || null,
  };
}
