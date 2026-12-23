// Animations communes aux listes de l'Espace pompiers.
export const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const DOUX = "cubic-bezier(0.2, 0.8, 0.2, 1)";

// N'écrit que ce qui a changé : les animations en cours ne sont pas coupées.
// Renvoie true si le contenu a été remplacé.
const contenus = new WeakMap();
export function ecrire(el, html) {
  if (contenus.get(el) === html) return false;
  contenus.set(el, html);
  el.innerHTML = html;
  return true;
}

// Pose les éléments dans la liste, dans l'ordre donné. Ceux qui changent de
// place glissent, les nouveaux montent un par un.
export function placer(liste, elements, attendre = 0) {
  const avant = new Map([...liste.children].map((e) => [e, e.getBoundingClientRect()]));
  const actif = document.activeElement;
  [...liste.children].forEach((e) => elements.includes(e) || e.remove());
  elements.forEach((e, i) => liste.children[i] !== e && liste.insertBefore(e, liste.children[i] || null));
  if (actif?.isConnected && actif !== document.activeElement) actif.focus({ preventScroll: true });
  if (calme() || !liste.offsetParent) return;
  let rang = 0;
  elements.forEach((e) => {
    const a = avant.get(e);
    if (!a) {
      e.animate([{ opacity: 0, transform: "translateY(34px) scale(0.96)" }, { opacity: 1, transform: "none" }], {
        duration: 520, delay: attendre + Math.min(rang++, 10) * 55, easing: DOUX, fill: "backwards",
      });
      return;
    }
    if (!a.width) return;
    const b = e.getBoundingClientRect();
    const [dx, dy] = [a.left - b.left, a.top - b.top];
    if (dx || dy) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 480, easing: DOUX });
  });
}

export const initiales = (nom) => (nom || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
