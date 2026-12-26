// Mode clair ou sombre. Sans choix, l'application s'ouvre en clair.
// Le mode est posé dès le début de la page par le petit script de index.html ;
// ici, on gère les boutons et le changement.
import { calme } from "./anim.js";

const CLE = "alerte-secours-theme";
const racine = document.documentElement;
const sombre = () => racine.dataset.theme === "sombre";
const systeme = matchMedia("(prefers-color-scheme: dark)");
let choisi = racine.dataset.theme || "clair"; // clair | sombre | auto (comme le téléphone)
const effectif = () => (choisi === "auto" ? (systeme.matches ? "sombre" : "clair") : choisi);

function appliquer(theme) {
  racine.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === "sombre" ? "#0B0D10" : "#1C1F23";
  document.querySelectorAll("[data-theme-choix]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.themeChoix === choisi));
  document.querySelectorAll("[data-theme-bascule]").forEach((b) => {
    b.setAttribute("aria-label", theme === "sombre" ? "Passer en mode clair" : "Passer en mode sombre");
    b.innerHTML = `<i data-lucide="${theme === "sombre" ? "sun" : "moon"}"></i>`;
  });
}

function choisir(theme, bouton) {
  if (theme === choisi) return;
  choisi = theme;
  try {
    localStorage.setItem(CLE, choisi);
  } catch {
    // Stockage refusé : le choix vaut jusqu'à la fermeture de la page.
  }
  theme = effectif();
  if (theme === racine.dataset.theme || !document.startViewTransition || calme()) return appliquer(theme);
  // Le nouveau mode s'étend en cercle depuis le bouton.
  const b = bouton.getBoundingClientRect();
  const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
  const rayon = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  racine.classList.add("change-theme");
  const t = document.startViewTransition(() => appliquer(theme));
  t.ready
    .then(() =>
      racine.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${rayon}px at ${x}px ${y}px)`] },
        { duration: 550, easing: "cubic-bezier(0.65, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" }
      )
    )
    .catch(() => {});
  t.finished.finally(() => racine.classList.remove("change-theme"));
}

export function initTheme() {
  document.addEventListener("click", (e) => {
    const choix = e.target.closest("[data-theme-choix]");
    if (choix) return choisir(choix.dataset.themeChoix, choix);
    const bascule = e.target.closest("[data-theme-bascule]");
    if (bascule) choisir(sombre() ? "clair" : "sombre", bascule);
  });
  try {
    if (localStorage.getItem(CLE) === "auto") choisi = "auto";
  } catch {
    // Stockage refusé : mode clair.
  }
  systeme.addEventListener("change", () => choisi === "auto" && appliquer(effectif()));
  appliquer(effectif());
}
