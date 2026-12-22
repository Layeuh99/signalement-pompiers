import { TYPES, DANGERS, STATUTS, MODE_DEMO } from "./constants.js";
import { resizeImage, showToast } from "./utils.js";
import { addReport, subscribeToSuivi } from "./reports.js";

const state = {
  type: null,
  danger: null,
  photo: null,
  coords: null,
  geoStatus: "loading", // loading | ok | error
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
  els.geoStrip = document.getElementById("geo-strip");
  els.geoIcon = document.getElementById("geo-icon");
  els.geoText = document.getElementById("geo-text");
  els.geoRetry = document.getElementById("geo-retry");
  els.geoManual = document.getElementById("geo-manual");
  els.geoMapWrap = document.getElementById("geo-map-wrap");
  document.getElementById("demo-note").classList.toggle("hidden", !MODE_DEMO);
  els.typeGrid = document.getElementById("type-grid");
  els.dangerRow = document.getElementById("danger-row");
  els.repere = document.getElementById("repere");
  els.sendHelp = document.getElementById("send-help");
  els.description = document.getElementById("description");
  els.nomTemoin = document.getElementById("nom-temoin");
  els.telephone = document.getElementById("telephone");
  els.photoInput = document.getElementById("photo-input");
  els.photoBtn = document.getElementById("photo-btn");
  els.photoPreviewWrap = document.getElementById("photo-preview-wrap");
  els.photoPreview = document.getElementById("photo-preview");
  els.photoRemove = document.getElementById("photo-remove");
  els.sendBtn = document.getElementById("send-btn");
  els.citoyenForm = document.getElementById("citoyen-form");
  els.citoyenSuccess = document.getElementById("citoyen-success");
  els.sendBar = document.getElementById("send-bar");
  els.newReportBtn = document.getElementById("new-report-btn");

  renderTypes();
  renderDangers();
  bindEvents();
  const id = suiviEnCours();
  if (id) showSuccess(id);
  else acquireLocation();
}

function renderTypes() {
  els.typeGrid.innerHTML = TYPES.map(
    (t) => `<button class="type-card" data-type="${t.id}"><i data-lucide="${t.icon}"></i> ${t.label}</button>`
  ).join("");
  els.typeGrid.querySelectorAll(".type-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.type = btn.dataset.type;
      updateTypeUI();
      updateSendState();
    });
  });
}

function updateTypeUI() {
  const selected = TYPES.find((t) => t.id === state.type);
  els.typeGrid.querySelectorAll(".type-card").forEach((btn) => {
    const isSel = btn.dataset.type === state.type;
    btn.classList.toggle("selected", isSel);
    btn.style.borderColor = isSel ? selected.color : "";
    btn.style.background = isSel ? selected.color + "14" : "#fff";
    btn.style.color = isSel ? selected.color : "#1C1F23";
  });
}

function renderDangers() {
  els.dangerRow.innerHTML = DANGERS.map((d) => `<button type="button" class="gravite-btn" data-danger="${d.id}">${d.label}</button>`).join("");
  els.dangerRow.querySelectorAll(".gravite-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.danger = btn.dataset.danger;
      els.dangerRow.querySelectorAll(".gravite-btn").forEach((b) => {
        b.classList.toggle("selected", b.dataset.danger === state.danger);
      });
      updateSendState();
    });
  });
}

function bindEvents() {
  els.geoRetry.addEventListener("click", acquireLocation);
  els.geoManual.addEventListener("click", openGeoMap);
  els.telephone.addEventListener("input", updateSendState);
  updateSendState();

  els.photoBtn.addEventListener("click", () => els.photoInput.click());
  els.photoInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      state.photo = await resizeImage(file);
    } catch {
      showToast("Cette photo n'a pas pu être lue. Vous pouvez envoyer sans photo.", "error");
      return;
    }
    els.photoPreview.src = state.photo;
    els.photoPreviewWrap.classList.remove("hidden");
    els.photoBtn.classList.add("hidden");
  });
  els.photoRemove.addEventListener("click", () => {
    state.photo = null;
    els.photoInput.value = "";
    els.photoPreviewWrap.classList.add("hidden");
    els.photoBtn.classList.remove("hidden");
  });

  els.sendBtn.addEventListener("click", handleSubmit);
  els.newReportBtn.addEventListener("click", resetForm);
}

// Position choisie à la main : utile si le GPS est refusé ou imprécis, ou si le
// témoin n'est plus sur le lieu de l'urgence.
function openGeoMap() {
  els.geoMapWrap.classList.remove("hidden");
  const start = state.coords ? [state.coords.lat, state.coords.lng] : DAKAR;
  if (!geoMap) {
    geoMap = L.map("geo-map").setView(start, state.coords ? 16 : 11);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(geoMap);
    geoMap.on("click", (e) => setManual(e.latlng));
  } else {
    geoMap.setView(start, state.coords ? 16 : 11);
  }
  if (state.coords) placeMarker(start);
  requestAnimationFrame(() => geoMap.invalidateSize());
}

function placeMarker(latlng) {
  if (geoMarker) {
    geoMarker.setLatLng(latlng);
    return;
  }
  geoMarker = L.marker(latlng, {
    draggable: true,
    icon: L.divIcon({ className: "geo-pin", iconSize: [26, 26], iconAnchor: [13, 13] }),
  }).addTo(geoMap);
  geoMarker.on("dragend", () => setManual(geoMarker.getLatLng()));
}

function setManual({ lat, lng }) {
  state.coords = { lat, lng, precision: 0, manual: true };
  state.geoStatus = "ok";
  placeMarker([lat, lng]);
  updateGeoUI();
  updateSendState();
}

function acquireLocation() {
  state.geoStatus = "loading";
  updateGeoUI();
  if (!navigator.geolocation) {
    state.geoStatus = "error";
    updateGeoUI();
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (state.coords?.manual) return;
      state.coords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        precision: pos.coords.accuracy,
      };
      state.geoStatus = "ok";
      updateGeoUI();
      updateSendState();
    },
    () => {
      if (state.coords?.manual) return;
      state.geoStatus = "error";
      updateGeoUI();
      updateSendState();
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function updateGeoUI() {
  els.geoStrip.classList.remove("ok", "error");
  els.geoRetry.classList.add("hidden");
  if (state.geoStatus === "loading") {
    els.geoIcon.innerHTML = '<i data-lucide="loader-circle" class="spin"></i>';
    els.geoText.textContent = "Localisation en cours…";
  } else if (state.geoStatus === "ok") {
    els.geoStrip.classList.add("ok");
    els.geoIcon.innerHTML = '<i data-lucide="map-pin"></i>';
    els.geoText.textContent = state.coords.manual
      ? "Position placée sur la carte"
      : `Position acquise, à ${Math.round(state.coords.precision)} m près`;
  } else {
    els.geoStrip.classList.add("error");
    els.geoIcon.innerHTML = '<i data-lucide="triangle-alert"></i>';
    els.geoText.textContent = "Position introuvable. Placez-la sur la carte.";
    els.geoRetry.classList.remove("hidden");
  }
}

function champsManquants() {
  const manque = [];
  if (!state.type) manque.push("ce qui se passe");
  if (!state.danger) manque.push("les personnes en danger");
  if (state.geoStatus !== "ok") manque.push("la position");
  if (els.telephone.value.replace(/\D/g, "").length < 7) manque.push("votre téléphone");
  return manque;
}

function updateSendState() {
  const manque = champsManquants();
  els.sendBtn.disabled = manque.length > 0 || state.sending;
  els.sendHelp.textContent = manque.length ? `Il manque : ${manque.join(", ")}.` : "";
}

async function handleSubmit() {
  if (champsManquants().length || state.sending) return;

  state.sending = true;
  els.sendBtn.innerHTML = '<i data-lucide="loader-circle" class="spin"></i> Envoi en cours…';
  updateSendState();

  try {
    // Un second appui attend le même envoi, pour ne pas créer de doublon.
    pending ??= addReport({
      type: state.type,
      danger: state.danger,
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
  } catch (e) {
    console.error(e);
    if (e?.code !== "timeout") pending = null;
    showToast(
      e?.code === "timeout"
        ? "Envoi non confirmé, le réseau est trop faible. Appelez le 18."
        : "Le signalement n'est pas parti. Appelez le 18.",
      "error"
    );
  } finally {
    state.sending = false;
    els.sendBtn.innerHTML = '<i data-lucide="siren"></i> Alerter les sapeurs-pompiers';
    updateSendState();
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
  els.citoyenForm.classList.add("hidden");
  els.sendBar.classList.add("hidden");
  els.citoyenSuccess.classList.remove("hidden");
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
  state.coords = null;
  els.geoMapWrap.classList.add("hidden");
  state.type = null;
  state.danger = null;
  state.photo = null;
  state.sending = false;

  els.repere.value = "";
  els.description.value = "";
  els.nomTemoin.value = "";
  els.telephone.value = "";
  els.photoInput.value = "";
  els.photoPreviewWrap.classList.add("hidden");
  els.photoBtn.classList.remove("hidden");
  updateTypeUI();
  els.dangerRow.querySelectorAll(".gravite-btn").forEach((b) => b.classList.remove("selected"));

  els.citoyenSuccess.classList.add("hidden");
  els.citoyenForm.classList.remove("hidden");
  els.sendBar.classList.remove("hidden");

  acquireLocation();
  updateSendState();
}
