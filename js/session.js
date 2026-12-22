// Ferme la session d'un pompier après 15 minutes sans activité, que
// l'application soit restée ouverte, en arrière-plan ou fermée.
//
// Exception : quand les alertes sonores sont activées, le pompier est de garde.
// Il peut surveiller l'écran sans y toucher, sa session reste ouverte. Si le
// téléphone met l'application en pause plus de 15 minutes, elle se ferme.
const DELAI_MS = 15 * 60 * 1000;
const AVERTIR_MS = 60 * 1000;
const CLE = "alerte-secours-activite";

let dernier = 0; // si le stockage est refusé, vaut tant que la page est ouverte
let averti = false;

function lire() {
  try {
    return Math.max(dernier, Number(localStorage.getItem(CLE)) || 0);
  } catch {
    return dernier;
  }
}

export function noterActivite() {
  dernier = Date.now();
  averti = false;
  try {
    localStorage.setItem(CLE, String(dernier));
  } catch {
    // Stockage refusé : la valeur en mémoire suffit pour cette page.
  }
}

// Une session ouverte avant cette règle n'a pas encore d'heure d'activité.
export const sessionExpiree = () => lire() > 0 && Date.now() - lire() > DELAI_MS;

// connecte() et deGarde() disent l'état du moment ; expirer() déconnecte ;
// avertir() prévient une minute avant.
export function surveillerSession({ connecte, deGarde, expirer, avertir }) {
  // L'expiration est toujours vérifiée d'abord : le premier appui au retour ne
  // doit pas prolonger une session déjà terminée.
  const verifier = (activite) => {
    if (!connecte()) return;
    if (sessionExpiree()) expirer();
    else if (activite || deGarde()) noterActivite();
    else if (!averti && lire() && Date.now() - lire() > DELAI_MS - AVERTIR_MS) {
      averti = true;
      avertir();
    }
  };
  ["pointerdown", "keydown", "wheel", "touchmove"].forEach((e) => window.addEventListener(e, () => verifier(true), { passive: true, capture: true }));
  ["focus", "pageshow"].forEach((e) => window.addEventListener(e, () => verifier(false)));
  document.addEventListener("visibilitychange", () => verifier(false));
  setInterval(() => verifier(false), 15000);
}
