import { initCitoyenView, suiviEnCours } from "./citoyen.js";
import { initPompierView } from "./pompier.js";
import { initTheme } from "./theme.js";

// Les icônes (Lucide) sont insérées sous forme de balises <i data-lucide="...">
// par le HTML généré dynamiquement (listes, popups de carte, boutons...).
// On les transforme en SVG dès qu'elles apparaissent dans le DOM, plutôt que
// d'appeler lucide.createIcons() manuellement après chaque rendu.
//
// Important : lucide.createIcons() conserve l'attribut data-lucide sur le SVG
// généré (pour du debug interne à la lib) et retraite sans condition tout
// élément qui le porte. L'appeler après CHAQUE mutation sans filtre créerait
// donc une boucle infinie (le SVG généré redéclenche l'observateur, qui
// rappelle createIcons(), qui régénère un SVG, etc.) : on ne l'appelle que
// s'il reste au moins un <i data-lucide> non encore converti.
const iconObserver = new MutationObserver(() => {
  if (document.querySelector("i[data-lucide]")) {
    window.lucide?.createIcons();
  }
});
iconObserver.observe(document.body, { childList: true, subtree: true });
window.lucide?.createIcons();

initTheme();

const VUES = { accueil: "view-accueil", signaler: "view-citoyen", pompiers: "view-pompier" };
const roleSwitch = document.getElementById("role-switch");
const onglets = { signaler: document.getElementById("tab-citoyen"), pompiers: document.getElementById("tab-pompier") };
const initialiser = { signaler: initCitoyenView, pompiers: initPompierView };

// Chaque vue a son adresse (#signaler, #pompiers) : on peut partager un lien
// direct, et le bouton retour du téléphone fonctionne. Le GPS n'est demandé
// qu'à l'ouverture du formulaire.
function afficherVue() {
  const demandee = location.hash.slice(1);
  const vue = VUES[demandee] ? demandee : "accueil";
  Object.entries(VUES).forEach(([nom, id]) => document.getElementById(id).classList.toggle("hidden", nom !== vue));
  Object.entries(onglets).forEach(([nom, btn]) => btn.classList.toggle("active", nom === vue));
  roleSwitch.classList.toggle("hidden", vue === "accueil");
  document.body.dataset.vue = vue;
  initialiser[vue]?.();
  delete initialiser[vue];
  window.dispatchEvent(new Event("resize"));
  window.scrollTo(0, 0);
}

Object.entries(onglets).forEach(([nom, btn]) => btn.addEventListener("click", () => (location.hash = nom)));
window.addEventListener("hashchange", afficherVue);

// Installation sur l'écran d'accueil et ouverture avec un réseau faible.
// Une nouvelle version se télécharge pendant qu'on utilise l'ancienne, puis sert
// à l'ouverture suivante. On recharge tout de suite seulement si personne n'a
// encore touché l'écran : après, cela couperait l'alarme ou effacerait un
// formulaire commencé.
if ("serviceWorker" in navigator) {
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener("controllerchange", () => window.premierAppui || location.reload(), { once: true });
  }
  navigator.serviceWorker
    .register("sw.js")
    .then((reg) => {
      // Application laissée ouverte : on cherche une mise à jour au retour.
      let verifie = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.hidden || Date.now() - verifie < 3600000) return;
        verifie = Date.now();
        reg.update().catch(() => {});
      });
    })
    .catch((err) => console.warn("Mode hors ligne indisponible :", err));
}

// Écran d'ouverture. Un témoin ne doit pas attendre : il s'efface dès que la
// page est utilisable. L'Espace pompiers attend les alertes ou l'écran de
// connexion. Dans tous les cas, le CSS l'efface au bout de 9 secondes.
const ouverture = document.getElementById("ouverture");
function fermerOuverture() {
  if (!ouverture.isConnected) return;
  ouverture.classList.add("fini");
  setTimeout(() => ouverture.remove(), 400);
}
ouverture.addEventListener("click", fermerOuverture);
window.addEventListener("pompiers-prets", fermerOuverture, { once: true });

// Un témoin qui a un signalement en cours retrouve directement son suivi.
if (!location.hash && suiviEnCours()) location.replace("#signaler");
else afficherVue();

if (location.hash === "#signaler") fermerOuverture();
else if (location.hash !== "#pompiers") setTimeout(fermerOuverture, Math.max(0, 1200 - performance.now()));
