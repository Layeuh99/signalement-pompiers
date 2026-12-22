// Photos des signalements, chargées à la demande et gardées le temps de la
// session : la liste est redessinée à chaque nouveauté.
import { chargerPhoto } from "./reports.js";
import { safePhoto, showToast } from "./utils.js";

const vues = new Map();

export const oublierPhotos = () => vues.clear();

const image = (photo) => `<img class="report-photo" src="${photo}" alt="Photo de l'incident" />`;

// Les signalements d'avant le 23 décembre 2026 contiennent encore leur photo.
export function blocPhoto(r) {
  const photo = safePhoto(r.photo) || vues.get(r.id);
  if (photo) return image(photo);
  return r.avecPhoto
    ? `<button type="button" class="report-voir-photo" data-report-id="${r.id}"><i data-lucide="image"></i> Voir la photo</button>`
    : "";
}

export async function voirPhoto(bouton) {
  const id = bouton.dataset.reportId;
  bouton.disabled = true;
  bouton.textContent = "Chargement de la photo…";
  try {
    const photo = safePhoto(await chargerPhoto(id));
    if (!photo) throw new Error("photo absente");
    vues.set(id, photo);
    // La liste a pu être redessinée pendant le chargement.
    document.querySelectorAll(`.report-voir-photo[data-report-id="${id}"]`).forEach((b) => (b.outerHTML = image(photo)));
  } catch (err) {
    console.error(err);
    bouton.disabled = false;
    bouton.textContent = "Réessayer de voir la photo";
    showToast("La photo n'a pas pu être chargée.", "error");
  }
}
