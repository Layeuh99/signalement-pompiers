import { TYPES, DANGERS, STATUTS, MODE_DEMO } from "./constants.js";
import { iconeType } from "./icones.js";
import { resizeImage, showToast } from "./utils.js";
import { addReport, subscribeToSuivi } from "./reports.js";
import { CLE_APP_CHECK } from "./firebase-config.js";

const state = {
  type: null,
  danger: null,
  photo: null,
  coords: null,
  sending: false,
};

// Au-delà de ce délai sans confirmation du serveur, on prévient le témoin au
// lieu de le laisser attendre : hors réseau, Firestore ne renvoie pas d'erreur.
const SEND_TIMEOUT_MS = 12000;
const DAKAR = [14.7167, -17.4677];

const els = {};
let pending = null;
let stopSuivi = null;
const SUIVI_KEY = "alerte-secours-suivi";
const SUIVI_DUREE_MS = 24 * 60 * 60 * 1000;
let geoMap = null;
let geoMarker = null;

export function initCitoyenView() {
  const $ = (id) => document.getElementById(id);
  document.getElementById("mention-recaptcha").classList.toggle("hidden", !CLE_APP_CHECK);
  document.getElementById("demo-note").classList.toggle("hidden", !MODE_DEMO);
  // En démonstration, personne ne reçoit les signalements : on ne l'affirme pas.
  $("transmis").classList.toggle("hidden", MODE_DEMO);
  Object.assign(els, {
    form: $("citoyen-form"),
    success: $("citoyen-success"),
    typeGrid: $("type-grid"),
    dangerRow: $("danger-row"),
    lieu: $("lieu"),
    recherche: $("lieu-recherche"),
    resultats: $("lieu-resultats"),
    lat: $("lieu-lat"),
    lng: $("lieu-lng"),
    geoText: $("geo-text"),
    repere: $("repere"),
    description: $("description"),
    reste: $("description-reste"),
    photoInput: $("photo-input"),
    photoCamera: $("photo-camera"),
    photoChoix: $("photo-choix"),
    photoWrap: $("photo-preview-wrap"),
    photoPreview: $("photo-preview"),
    nomTemoin: $("nom-temoin"),
    telephone: $("telephone"),
    sendBtn: $("send-btn"),
    echec: $("echec-envoi"),
    echecTitre: $("echec-titre"),
  });

  // Mêmes choix et même ordre que le formulaire Survey123.
  rendreChoix(els.typeGrid, "type", TYPES.map((t) => ({ id: t.id, label: t.id === "autre" ? "Autre" : t.label, color: t.color })));
  rendreChoix(els.dangerRow, "danger", ["oui", "non", "nsp"].map((id) => DANGERS.find((d) => d.id === id)));
  bindEvents();
  const id = suiviEnCours();
  if (id) showSuccess(id);
  else ouvrirLieu();
}

function rendreChoix(conteneur, nom, choix) {
  conteneur.innerHTML = choix
    .map((c) => `<label class="choix-carte"><input type="radio" name="${nom}" value="${c.id}" />${nom === "type" ? `<i class="choix-icone" style="--c:${c.color}">${iconeType(c.id)}</i>` : ""}<span>${c.label}</span></label>`)
    .join("");
  conteneur.addEventListener("change", (e) => {
    state[nom] = e.target.value;
    if (nom === "type") erreur("q-type", "");
  });
}

function erreur(question, message) {
  const q = document.getElementById(question);
  q.classList.toggle("invalide", !!message);
  q.querySelector(".erreur").textContent = message;
}

function bindEvents() {
  els.form.addEventListener("submit", handleSubmit);
  // Entrée dans un champ ne doit pas envoyer un signalement incomplet.
  els.form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
    e.preventDefault();
    if (e.target === els.recherche) chercherLieu();
  });
  document.getElementById("lieu-chercher").addEventListener("click", chercherLieu);
  els.recherche.addEventListener("input", () => els.resultats.classList.add("hidden"));
  [els.lat, els.lng].forEach((i) => i.addEventListener("change", lireCoordonnees));
  els.description.addEventListener("input", () => (els.reste.textContent = 1000 - els.description.value.length));
  els.telephone.addEventListener("input", () => {
    if (telephoneValide()) erreur("q-telephone", "");
  });

  const deposer = document.getElementById("photo-btn");
  deposer.addEventListener("click", () => els.photoInput.click());
  document.getElementById("photo-prendre").addEventListener("click", () => els.photoCamera.click());
  [els.photoInput, els.photoCamera].forEach((i) => i.addEventListener("change", () => choisirPhoto(i.files?.[0])));
  els.photoChoix.addEventListener("dragover", (e) => e.preventDefault());
  els.photoChoix.addEventListener("drop", (e) => {
    e.preventDefault();
    choisirPhoto(e.dataTransfer.files?.[0]);
  });
  document.getElementById("photo-remove").addEventListener("click", retirerPhoto);
  document.getElementById("new-report-btn").addEventListener("click", resetForm);
}

async function choisirPhoto(file) {
  if (!file) return;
  try {
    state.photo = await resizeImage(file);
  } catch {
    showToast("Cette photo n'a pas pu être lue. Vous pouvez envoyer sans photo.", "error");
    return;
  }
  els.photoPreview.src = state.photo;
  els.photoWrap.classList.remove("hidden");
  els.photoChoix.classList.add("hidden");
}

function retirerPhoto() {
  state.photo = null;
  els.photoInput.value = els.photoCamera.value = "";
  els.photoWrap.classList.add("hidden");
  els.photoChoix.classList.remove("hidden");
}

// ---------- Lieu de l'incident ----------

function bouton(icone, titre, action) {
  const b = L.DomUtil.create("a", "lieu-outil");
  b.href = "#";
  b.role = "button";
  b.title = titre;
  b.setAttribute("aria-label", titre);
  b.innerHTML = `<i data-lucide="${icone}"></i>`;
  L.DomEvent.disableClickPropagation(b);
  L.DomEvent.on(b, "click", (e) => {
    L.DomEvent.preventDefault(e);
    action();
  });
  return b;
}

function groupe(position, boutons) {
  const c = L.control({ position });
  c.onAdd = () => {
    const div = L.DomUtil.create("div", "leaflet-bar");
    div.append(...boutons);
    return div;
  };
  c.addTo(geoMap);
}

// La carte est toujours visible. Le point se place à la position du téléphone,
// puis se corrige : toucher la carte, chercher un lieu ou saisir les coordonnées.
function ouvrirLieu() {
  if (!geoMap) {
    geoMap = L.map("geo-map").setView(DAKAR, 11);
    const plan = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { className: "plan",
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(geoMap);
    const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxZoom: 19,
      attribution: "Tiles &copy; Esri",
    });
    groupe("topleft", [
      bouton("house", "Vue de départ", () => geoMap.setView(DAKAR, 11)),
      bouton("locate", "Ma position", () => acquireLocation(true)),
      bouton("maximize", "Agrandir ou réduire la carte", () => {
        els.lieu.classList.toggle("plein");
        geoMap.invalidateSize();
      }),
    ]);
    groupe("topright", [
      bouton("layers", "Plan ou satellite", () => {
        const [avant, apres] = geoMap.hasLayer(plan) ? [plan, satellite] : [satellite, plan];
        geoMap.removeLayer(avant).addLayer(apres);
      }),
      bouton("trash-2", "Effacer le point", () => fixerLieu(null)),
    ]);
    geoMap.on("click", (e) => fixerLieu({ lat: e.latlng.lat, lng: e.latlng.lng, precision: 0, manual: true }));
  }
  requestAnimationFrame(() => geoMap.invalidateSize());
  acquireLocation();
}

const auSenegal = (c) => c.lat >= 12 && c.lat <= 17 && c.lng >= -18 && c.lng <= -11;

function fixerLieu(coords, zoom) {
  state.coords = coords;
  els.lat.value = coords ? coords.lat.toFixed(6) : "";
  els.lng.value = coords ? coords.lng.toFixed(6) : "";
  if (!coords) {
    geoMarker?.remove();
    geoMarker = null;
    els.geoText.textContent = "Touchez la carte à l'endroit de l'incident.";
    return;
  }
  const point = [coords.lat, coords.lng];
  if (geoMarker) geoMarker.setLatLng(point);
  else {
    geoMarker = L.marker(point, {
      draggable: true,
      title: "Lieu de l'incident",
      icon: L.divIcon({ className: "geo-pin", iconSize: [26, 26], iconAnchor: [13, 13] }),
    }).addTo(geoMap);
    geoMarker.on("dragend", () => {
      const { lat, lng } = geoMarker.getLatLng();
      fixerLieu({ lat, lng, precision: 0, manual: true });
    });
  }
  if (zoom) geoMap.setView(point, zoom);
  els.geoText.textContent = coords.manual
    ? "Point placé à la main."
    : `Votre position, à ${Math.round(coords.precision)} m près. Déplacez le point si l'incident est ailleurs.`;
  erreur("q-lieu", auSenegal(coords) ? "" : "Ce point est hors du Sénégal.");
}

function lireCoordonnees() {
  const [lat, lng] = [els.lat, els.lng].map((i) => (i.value.trim() ? Number(i.value.replace(",", ".")) : NaN));
  if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) fixerLieu({ lat, lng, precision: 0, manual: true }, 16);
}

async function chercherLieu() {
  const q = els.recherche.value.trim();
  if (q.length < 3) return;
  const message = (t) => {
    els.resultats.replaceChildren(Object.assign(document.createElement("li"), { textContent: t }));
    els.resultats.classList.remove("hidden");
  };
  message("Recherche…");
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=sn&accept-language=fr&q=${encodeURIComponent(q)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(r.status);
    const lieux = await r.json();
    if (!lieux.length) return message("Aucun lieu trouvé. Touchez la carte pour placer le point.");
    els.resultats.replaceChildren(
      ...lieux.map((l) => {
        const b = Object.assign(document.createElement("button"), { type: "button", textContent: l.display_name });
        b.addEventListener("click", () => {
          els.resultats.classList.add("hidden");
          fixerLieu({ lat: Number(l.lat), lng: Number(l.lon), precision: 0, manual: true }, 16);
        });
        const li = document.createElement("li");
        li.append(b);
        return li;
      })
    );
  } catch {
    message("La recherche ne répond pas. Touchez la carte pour placer le point.");
  }
}

// force : le témoin a demandé sa position, elle remplace un point placé à la main.
function acquireLocation(force = false) {
  const echec = () => {
    if (!state.coords) els.geoText.textContent = "Position introuvable. Touchez la carte à l'endroit de l'incident.";
    else if (force) showToast("Votre position est introuvable.", "error");
  };
  if (!navigator.geolocation) return echec();
  if (!state.coords) els.geoText.textContent = "Localisation en cours…";
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (state.coords?.manual && !force) return;
      fixerLieu({ lat: pos.coords.latitude, lng: pos.coords.longitude, precision: pos.coords.accuracy }, 16);
    },
    echec,
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

const telephoneValide = () => els.telephone.value.replace(/\D/g, "").length >= 7;

// Signale chaque réponse manquante sous sa question, et va à la première.
function verifier() {
  erreur("q-type", state.type ? "" : "Cette question est obligatoire.");
  erreur("q-lieu", !state.coords ? "Placez le point sur la carte." : auSenegal(state.coords) ? "" : "Ce point est hors du Sénégal.");
  erreur("q-telephone", telephoneValide() ? "" : "Indiquez un numéro pour que les pompiers puissent vous rappeler.");
  const premiere = els.form.querySelector(".invalide");
  premiere?.scrollIntoView({ behavior: "smooth", block: "center" });
  return !premiere;
}

async function handleSubmit(e) {
  e.preventDefault();
  if (state.sending || !verifier()) return;

  state.sending = true;
  els.sendBtn.disabled = true;
  els.sendBtn.textContent = "Envoi en cours…";
  els.echec.classList.add("hidden");

  try {
    // Un second appui attend le même envoi, pour ne pas créer de doublon.
    pending ??= addReport({
      type: state.type,
      danger: state.danger || "nsp", // sans réponse = « Je ne sais pas »
      repere: els.repere.value.trim(),
      description: els.description.value.trim(),
      nomTemoin: els.nomTemoin.value.trim(),
      telephone: els.telephone.value.trim(),
      lat: state.coords.lat,
      lng: state.coords.lng,
      precision: Math.round(state.coords.precision || 0),
      positionManuelle: !!state.coords.manual,
      photo: state.photo || null,
      status: "nouveau",
    });
    pending.then(showSuccess, () => {});
    await Promise.race([
      pending,
      new Promise((_, reject) => setTimeout(() => reject({ code: "timeout" }), SEND_TIMEOUT_MS)),
    ]);
  } catch (err) {
    console.error(err);
    if (err?.code !== "timeout") pending = null;
    // Reste à l'écran, avec le bouton d'appel : un message bref pourrait être manqué.
    els.echecTitre.textContent = err?.code === "timeout" ? "Envoi non confirmé, le réseau est trop faible." : "Le signalement n'est pas parti.";
    els.echec.classList.remove("hidden");
    els.echec.scrollIntoView({ behavior: "smooth", block: "center" });
  } finally {
    state.sending = false;
    els.sendBtn.disabled = false;
    els.sendBtn.textContent = "Envoyer";
  }
}

// Le témoin retrouve le suivi de son dernier signalement s'il rouvre la page
// dans les 24 heures.
export function suiviEnCours() {
  try {
    const { id, le } = JSON.parse(localStorage.getItem(SUIVI_KEY)) || {};
    return id && Date.now() - le <= SUIVI_DUREE_MS ? id : null;
  } catch {
    return null;
  }
}

function afficherEtape(status) {
  const rang = STATUTS[status]?.suivi ?? 0;
  document.querySelectorAll("#suivi li").forEach((li, i) => {
    // Signalement clos : l'équipe n'est pas forcément venue, on ne l'affirme pas.
    li.classList.toggle("hidden", rang === 4 && (i === 2 || i === 3));
    li.classList.toggle("fait", i <= rang);
    li.classList.toggle("actuel", i === rang);
  });
}

function showSuccess(id) {
  try {
    if (!localStorage.getItem(SUIVI_KEY)?.includes(id)) localStorage.setItem(SUIVI_KEY, JSON.stringify({ id, le: Date.now() }));
  } catch {
    // Stockage refusé : le suivi reste affiché tant que la page est ouverte.
  }
  afficherEtape("nouveau");
  stopSuivi?.();
  stopSuivi = subscribeToSuivi(
    id,
    (s) => (s ? afficherEtape(s.status) : showToast("Ce signalement n'est plus suivi. En cas de danger, appelez le 18.", "error")),
    () => showToast("Le suivi est interrompu. En cas de danger, appelez le 18.", "error")
  );
  els.form.classList.add("hidden");
  els.success.classList.remove("hidden");
  window.scrollTo(0, 0);
}

function resetForm() {
  pending = null;
  stopSuivi?.();
  stopSuivi = null;
  try {
    localStorage.removeItem(SUIVI_KEY);
  } catch {
    // Rien à effacer.
  }
  Object.assign(state, { type: null, danger: null, sending: false });
  els.form.reset();
  els.reste.textContent = "1000";
  els.resultats.classList.add("hidden");
  retirerPhoto();
  ["q-type", "q-lieu", "q-telephone"].forEach((q) => erreur(q, ""));
  els.success.classList.add("hidden");
  els.form.classList.remove("hidden");
  window.scrollTo(0, 0);
  if (geoMap) fixerLieu(null);
  ouvrirLieu();
}
