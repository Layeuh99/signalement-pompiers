// Casernes de sapeurs-pompiers du Sénégal (BNSP), décembre 2026.
// Positions : OpenStreetMap (© contributeurs OpenStreetMap, licence ODbL).
// Noms des compagnies et téléphones : liste BNSP de servicepublic.gouv.sn,
// complétée par la presse pour les casernes récentes.
// approx: true = position exacte inconnue, point placé au centre de la ville.
// Détail des sources et remarques : donnees/casernes_senegal.csv.
// sn-4 a été retirée : doublon de Gorée (sn-9). Ne pas réutiliser cet identifiant.
export const CASERNES = [
  { id: "sn-1", name: "État-major BNSP et caserne Malick Sy, Dakar", lat: 14.6833898, lng: -17.4396038, tel: "33 829 22 00" },
  { id: "sn-2", name: "Caserne Sapeurs-Pompiers, Dakar (secteur Hann)", lat: 14.7262067, lng: -17.4397137 },
  { id: "sn-3", name: "Centre de secours des Parcelles Assainies", lat: 14.7604944, lng: -17.4372039, tel: "33 855 77 21" },
  { id: "sn-5", name: "12e compagnie, Dieuppeul", lat: 14.7180717, lng: -17.4571792, tel: "33 825 42 92" },
  { id: "sn-6", name: "13e compagnie, Guédiawaye", lat: 14.7714256, lng: -17.3880179, tel: "33 837 06 75" },
  { id: "sn-7", name: "Caserne Sapeurs-Pompiers ZI Mbao", lat: 14.7425317, lng: -17.3410936 },
  { id: "sn-8", name: "Caserne Sapeurs-Pompiers (Aéroport AIBD)", lat: 14.6657587, lng: -17.0698672 },
  { id: "sn-9", name: "Caserne de Gorée", lat: 14.6692412, lng: -17.400387, tel: "33 822 27 51" },
  { id: "sn-10", name: "Caserne de Rufisque", lat: 14.7234044, lng: -17.2819405, tel: "33 836 47 09" },
  { id: "sn-11", name: "21e compagnie, Thiès", lat: 14.7901895, lng: -16.9244693, tel: "33 951 14 01" },
  { id: "sn-12", name: "51e compagnie, Saint-Louis", lat: 16.0337691, lng: -16.5031852, tel: "33 961 12 56" },
  { id: "sn-13", name: "23e compagnie, Touba", lat: 14.8397456, lng: -15.888264, tel: "33 976 41 81" },
  { id: "sn-14", name: "42e compagnie, Kolda", lat: 12.8963169, lng: -14.9277194, tel: "33 996 15 62" },
  { id: "sn-15", name: "61e compagnie, Tambacounda", lat: 13.7753497, lng: -13.6814149, tel: "33 981 18 00" },
  { id: "sn-16", name: "Caserne de Linguère", lat: 15.3978484, lng: -15.1231737, tel: "33 968 11 82" },
  { id: "sn-17", name: "Caserne de Cap Skirring", lat: 12.3802317, lng: -16.7309413, tel: "33 993 54 07" },
  { id: "sn-18", name: "31e compagnie, Kaolack", lat: 14.1386308, lng: -16.0746903, tel: "33 941 23 54" },
  { id: "sn-19", name: "32e compagnie, Fatick", lat: 14.3475192, lng: -16.4051338, tel: "33 949 21 06" },
  { id: "sn-20", name: "Caserne de Ngaye Mékhé", lat: 15.1112934, lng: -16.6392385, tel: "33 955 52 56" },
  { id: "sn-21", name: "Caserne de Guéoul", lat: 15.4843051, lng: -16.3370802 },
  { id: "sn-22", name: "52e compagnie, Louga", lat: 15.6192722, lng: -16.2110369, tel: "33 967 11 34" },
  { id: "sn-23", name: "Caserne de Tivaouane", lat: 14.9621322, lng: -16.8049045, tel: "33 955 19 73" },
  { id: "sn-24", name: "Caserne de Saly", lat: 14.4441031, lng: -17.0070417, tel: "33 957 06 02" },
  { id: "sn-25", name: "Compagnie spéciale du port autonome de Dakar", lat: 14.6751665, lng: -17.4325705 },
  { id: "sn-26", name: "Centre de secours de Keur Massar", lat: 14.779172, lng: -17.3227539 },
  { id: "sn-27", name: "41e compagnie, Ziguinchor", lat: 12.5847991, lng: -16.274256, tel: "33 991 10 63" },
  { id: "sn-28", name: "Caserne de Bignona", lat: 12.7954141, lng: -16.2331719, tel: "33 994 06 73" },
  { id: "sn-29", name: "43e compagnie, Sédhiou", lat: 12.7109084, lng: -15.5596283, tel: "33 995 00 32" },
  { id: "sn-30", name: "53e compagnie, Podor", lat: 16.6356876, lng: -14.9499495, tel: "33 965 16 65" },
  { id: "sn-31", name: "22e compagnie, Diourbel", lat: 14.654562, lng: -16.227822, tel: "33 971 13 19", approx: true },
  { id: "sn-32", name: "24e compagnie, Mbour", lat: 14.4207396, lng: -16.971484, tel: "33 957 25 84", approx: true },
  { id: "sn-33", name: "Centre de secours de Bambey", lat: 14.69548, lng: -16.449262, tel: "33 973 34 81", approx: true },
  { id: "sn-34", name: "Caserne de Khombole", lat: 14.760535, lng: -16.691803, tel: "33 953 10 28", approx: true },
  { id: "sn-35", name: "Caserne de Kaffrine", lat: 14.10197, lng: -15.548433, approx: true },
  { id: "sn-36", name: "Caserne de Foundiougne", lat: 14.1263545, lng: -16.4674807, tel: "33 947 14 41", approx: true },
  { id: "sn-37", name: "Caserne de Nioro du Rip", lat: 13.745571, lng: -15.774751, tel: "33 944 36 90", approx: true },
  { id: "sn-38", name: "Caserne de Koungheul", lat: 13.979578, lng: -14.803538, tel: "33 946 73 78", approx: true },
  { id: "sn-39", name: "Caserne de Vélingara", lat: 13.147235, lng: -14.107583, tel: "33 997 15 46", approx: true },
  { id: "sn-40", name: "Caserne de Kounkané", lat: 12.9279675, lng: -14.0778102, tel: "33 997 12 03", approx: true },
  { id: "sn-41", name: "Caserne de Médina Gounass", lat: 13.1388856, lng: -13.7601374, tel: "33 997 11 24", approx: true },
  { id: "sn-42", name: "Caserne de Richard Toll", lat: 16.466294, lng: -15.688449, tel: "33 963 32 42", approx: true },
  { id: "sn-43", name: "Caserne de Matam", lat: 15.656563, lng: -13.255916, tel: "33 966 22 65", approx: true },
  { id: "sn-44", name: "62e compagnie, Kédougou", lat: 12.5570752, lng: -12.1855655, tel: "33 985 11 30", approx: true },
  { id: "sn-45", name: "Caserne de Goudiry", lat: 14.1814908, lng: -12.7151588, approx: true },
  { id: "sn-46", name: "Centre de secours de Ndiaganiao", lat: 14.538246, lng: -16.726216, approx: true },
  { id: "sn-47", name: "15e compagnie, Diamniadio", lat: 14.7202187, lng: -17.1842439, approx: true },
  { id: "sn-48", name: "34e compagnie, Sokone", lat: 13.878452, lng: -16.372533, approx: true },
];

// Retourne la caserne la plus proche d'un point donné, avec la distance en km.
export function nearestCaserne(lat, lng) {
  let best = null;
  let bestDist = Infinity;
  for (const c of CASERNES) {
    const d = distanceKm(lat, lng, c.lat, c.lng);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best ? { caserne: best, distanceKm: bestDist } : null;
}

export function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Toutes les casernes, de la plus proche à la plus éloignée (à vol d'oiseau).
export function casernesParDistance(lat, lng) {
  return CASERNES.map((c) => ({ ...c, km: distanceKm(lat, lng, c.lat, c.lng) })).sort((a, b) => a.km - b.km);
}

// Caserne affectée par les pompiers, sinon la plus proche.
export function caserneDe(r) {
  const affectee = CASERNES.find((c) => c.id === r.caserne);
  if (affectee) return { caserne: affectee, affectee: true };
  const proche = Number.isFinite(r.lat) && Number.isFinite(r.lng) ? nearestCaserne(r.lat, r.lng) : null;
  return proche ? { caserne: proche.caserne, affectee: false } : null;
}

// Nom affiché, avec un avertissement quand la position n'est pas relevée.
export const nomCaserne = (c) => (c.approx ? `${c.name} (position approximative)` : c.name);
