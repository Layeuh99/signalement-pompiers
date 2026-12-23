import { subscribeToReports, marquerVues, definirAuteurVue } from "./reports.js";
import { renderReportCard, updateCaserneDistance } from "./reportCard.js";
import { initMap, renderMarkers, openReportPopup } from "./map.js";
import { TYPES, DANGERS, dangerDe, estClos, estEnCours } from "./constants.js";
import { showToast } from "./utils.js";
import { bindReportActions, effacer } from "./actions.js";
import { oublierPhotos } from "./photos.js";
import { organiser, parGravite } from "./groupes.js";
import { renderStats, ouvrirStats } from "./stats.js";
import { initFiche } from "./fiche.js";
import { initAlarme, majAlarme, activerSon, couperSon, sonActif, afficher as afficherAlarme } from "./alarme.js";
import { initGarde, suivreGarde, quitterGarde, afficherGarde, jeSuisDeGarde, peutArreter, monNom } from "./garde.js";
import { auth } from "./auth.js";
import { surveillerSession, sessionExpiree, noterActivite } from "./session.js";
import { login, logout, onAuthChange, envoyerLienMotDePasse } from "./auth.js";
import { initEquipe, fermerEquipe, afficherMembres, suivreProfil, noterConnexion, estActif, estAdmin, ROLES, messageErreur } from "./equipe.js";

const state = {
  reports: [], // tous les signalements reçus
  evenements: [], // après regroupement, hors corbeille
  corbeille: [],
  admin: false,
  fenetre: 30, // jours chargés ; 0 = tout
  loading: true,
  filter: "all",
  view: "list", // list | map | stats
};

const els = {};
let unsubscribe = null;
let arreterProfil = null;
let map = null;
let knownIds = null; // signalements déjà vus ; null avant le premier chargement
const PAGE_TITLE = document.title;

export async function initPompierView() {
  els.loginPanel = document.getElementById("pompier-login");
  els.loginForm = document.getElementById("pompier-login-form");
  els.email = document.getElementById("pompier-email");
  els.password = document.getElementById("pompier-password");
  els.loginBtn = document.getElementById("pompier-login-btn");
  els.dashboard = document.getElementById("pompier-dashboard");
  els.logoutBtn = document.getElementById("pompier-logout-btn");

  els.filters = document.getElementById("filters");
  els.list = document.getElementById("reports-list");
  els.viewToggle = document.getElementById("view-toggle");
  els.mapContainer = document.getElementById("pompier-map");
  els.panels = document.querySelector(".pompier-panels");
  els.stats = document.getElementById("pompier-stats");
  els.liveIndicator = document.getElementById("live-indicator");

  els.soundBtn = document.getElementById("sound-btn");
  els.soundBtn.addEventListener("click", toggleAlerts);
  initFiche();
  definirAuteurVue(() => (peutArreter() ? monNom() : null));
  initAlarme({ ouvrir: ouvrirAlerte, marquer, peutArreter, activer: () => sonActif() || toggleAlerts() });
  initGarde({ surChangement: () => (afficherAlarme(), afficherMembres()), sonActif, activerSon: () => sonActif() || toggleAlerts() });
  initEquipe();
  els.equipeBtn = document.getElementById("equipe-btn");
  document.getElementById("oubli-btn").addEventListener("click", motDePasseOublie);
  els.loginForm.addEventListener("submit", handleLogin);
  document.getElementById("oubli-ouvrir").addEventListener("click", () => modeConnexion("oubli"));
  document.getElementById("oubli-retour").addEventListener("click", () => modeConnexion("connexion"));
  document.getElementById("voir-mdp").addEventListener("click", (e) => {
    const bouton = e.currentTarget;
    const visible = els.password.type === "password";
    els.password.type = visible ? "text" : "password";
    bouton.setAttribute("aria-pressed", visible);
    bouton.setAttribute("aria-label", visible ? "Masquer le mot de passe" : "Afficher le mot de passe");
    bouton.innerHTML = `<i data-lucide="${visible ? "eye-off" : "eye"}"></i>`;
  });
  els.logoutBtn.addEventListener("click", async () => {
    if (jeSuisDeGarde() && !confirm("Vous êtes encore de garde.\n\nPassez d'abord la garde à un collègue. Se déconnecter quand même ?")) return;
    if (sonActif()) await toggleAlerts();
    logout();
  });

  els.session = document.getElementById("session-nom");
  const retourDuMail = new URLSearchParams(location.search).has("connexion");
  if (retourDuMail) {
    history.replaceState(null, "", location.pathname + location.hash);
    await logout();
    document.getElementById("oubli-info").textContent = "Connectez-vous avec votre adresse mail et le mot de passe que vous venez de choisir.";
  }

  let connecte = false;
  surveillerSession({
    connecte: () => connecte,
    deGarde: () => sonActif() || jeSuisDeGarde(),
    expirer: fermerSession,
    avertir: () => showToast("Session fermée dans une minute sans activité. Touchez l'écran pour rester connecté."),
  });

  // onAuthChange appelle immédiatement le callback avec l'état courant, puis
  // à chaque connexion/déconnexion : c'est ce qui bascule entre l'écran de
  // connexion et le tableau de bord.
  onAuthChange((user) => {
    // Retour après une longue absence : rien n'est affiché avant la déconnexion.
    if (user && sessionExpiree()) return fermerSession();
    connecte = !!user;
    if (user) noterActivite();
    els.loginPanel.classList.toggle("hidden", !!user);
    els.dashboard.classList.toggle("hidden", !user);

    arreterProfil?.();
    arreterProfil = null;
    els.session.textContent = user?.email || "";
    if (!user) {
      pret();
      return fermerAcces();
    }
    arreterProfil = suivreProfil(
      user.uid,
      (profil) => {
        els.session.textContent = `${profil?.nom || user.email} (${ROLES[profil?.role] || "Pompier"})`;
        state.admin = estAdmin(profil);
        els.equipeBtn.classList.toggle("hidden", !state.admin);
        if (!estAdmin(profil)) fermerEquipe();
        if (estActif(profil)) {
          suivreGarde(user.uid, profil);
          initDashboard();
        } else {
          fermerAcces();
          els.list.innerHTML = ACCES_REFUSE;
          pret();
        }
      },
      (err) => {
        console.error(err);
        setLiveStatus("error");
      }
    );
  });
}

// Prévient app.js que l'écran d'ouverture peut s'effacer.
const pret = () => window.dispatchEvent(new Event("pompiers-prets"));

async function fermerSession() {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  if (sonActif()) await toggleAlerts();
  const email = els.session.textContent && auth.currentUser?.email;
  await logout();
  modeConnexion("connexion");
  if (email) els.email.value = email;
  document.getElementById("oubli-info").textContent = "Session fermée après 15 minutes sans activité. Reconnectez-vous.";
}

const ACCES_REFUSE = `<div class="empty-row">Ce compte n'a pas accès à l'Espace pompiers. Adressez-vous à l'administrateur.</div>`;

// Coupe l'écoute et efface les signalements affichés.
function fermerAcces() {
  quitterGarde();
  majAlarme([]);
  unsubscribe?.();
  unsubscribe = null;
  fermerEquipe();
  els.equipeBtn.classList.add("hidden");
  state.reports = [];
  state.evenements = [];
  state.corbeille = [];
  state.filter = "all";
  oublierPhotos();
  els.stats.innerHTML = "";
  state.loading = true;
  knownIds = null;
  document.title = PAGE_TITLE;
  els.list.innerHTML = "";
  if (map) renderMarkers(map, []);
}

// Passe de la connexion à la demande de lien. Les vagues et le texte glissent
// (voir style.css) ; l'adresse déjà saisie est gardée.
function modeConnexion(mode) {
  els.loginPanel.dataset.mode = mode;
  els.password.required = mode === "connexion";
  document.getElementById("oubli-info").textContent = "";
  if (mode === "oubli" && !els.email.value) els.email.focus({ preventScroll: true });
}

async function motDePasseOublie(e) {
  const email = els.email.value.trim();
  if (!els.email.checkValidity()) {
    els.email.focus();
    showToast("Saisissez d'abord votre adresse mail.");
    return;
  }
  const bouton = e.currentTarget;
  bouton.disabled = true;
  try {
    await envoyerLienMotDePasse(email);
    // Même réponse si l'adresse est inconnue, pour ne pas révéler les comptes.
    document.getElementById("oubli-info").textContent =
      `Si ${email} correspond à un compte, un mail vient de partir. Regardez aussi dans les courriers indésirables. Le lien est valable une heure.`;
  } catch (err) {
    console.error(err);
    showToast(messageErreur(err), "error");
  } finally {
    bouton.disabled = false;
  }
}

async function handleLogin(e) {
  e.preventDefault();
  // Touche Entrée pendant la demande de lien.
  if (els.loginPanel.dataset.mode === "oubli") return document.getElementById("oubli-btn").click();
  els.loginBtn.disabled = true;
  els.loginBtn.innerHTML = '<i data-lucide="loader-circle" class="spin"></i> Connexion…';

  try {
    noterActivite(); // sinon l'ancienne absence refermerait la session aussitôt
    await login(els.email.value.trim(), els.password.value);
    els.password.value = "";
    document.getElementById("oubli-info").textContent = "";
    noterConnexion().catch(() => {}); // sans fiche, l'accès est refusé juste après
  } catch (err) {
    console.error(err);
    const inconnu = ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(err?.code);
    showToast(inconnu ? "Email ou mot de passe incorrect." : messageErreur(err), "error");
    els.loginForm.classList.remove("refus");
    void els.loginForm.offsetWidth;
    els.loginForm.classList.add("refus");
  } finally {
    els.loginBtn.disabled = false;
    els.loginBtn.innerHTML = '<i data-lucide="log-in"></i> Se connecter';
  }
}

// La carte et les filtres ne sont créés qu'une seule fois (sur la première
// connexion) ; l'écoute des signalements, elle, redémarre à chaque connexion
// (elle est coupée à la déconnexion, voir onAuthChange ci-dessus).
function initDashboard() {
  if (!map) {
    renderFilters();
    bindViewToggle();
    map = initMap("pompier-map");
    window.addEventListener("resize", () => map.invalidateSize());
  }

  if (!unsubscribe) ecouter();
}

// Charge une période plus longue, à la demande.
function elargir(jours) {
  if (state.fenetre === 0 || (jours && jours <= state.fenetre)) return;
  state.fenetre = jours;
  knownIds = null; // les anciens signalements ne sont pas des nouveautés
  unsubscribe?.();
  ecouter();
}

function afficherStats() {
  renderStats(els.stats, state.evenements, state.reports, { elargir, ouvrir: ouvrirSurCarte });
}

function ecouter() {
  unsubscribe = subscribeToReports(
    state.fenetre,
    (recus) => {
      const reports = recus.filter((r) => !r.corbeille);
      announceNew(reports, recus);
      majAlarme(recus);
      state.reports = reports;
      state.evenements = organiser(reports);
      state.corbeille = organiser(recus.filter((r) => r.corbeille));
      if (!state.corbeille.length && state.filter === "corbeille") state.filter = "all";
      state.loading = false;
      pret();
      setLiveStatus("ok");
      renderFilters();
      renderList();
      renderMarkers(map, getFilteredReports(), state.admin);
      if (state.view === "stats") afficherStats();
    },
    (error) => {
      unsubscribe = null;
      pret();
      setLiveStatus("error");
      if (error?.code === "permission-denied") {
        els.list.innerHTML = ACCES_REFUSE;
      }
      showToast(error?.code === "permission-denied" ? "Accès refusé pour ce compte." : "Connexion au serveur perdue. Rechargez la page.", "error");
    }
  );
}

// Alerte à l'arrivée d'un signalement : titre de l'onglet et notification.
// Le son et le bandeau sont gérés par alarme.js.
function announceNew(reports, recus) {
  const waiting = reports.filter((r) => r.status === "nouveau");
  document.title = waiting.length ? `(${waiting.length}) ${PAGE_TITLE}` : PAGE_TITLE;
  const fresh = knownIds ? waiting.filter((r) => !knownIds.has(r.id)).sort(parGravite) : [];
  knownIds = new Set(recus.map((r) => r.id));
  if (!fresh.length) return;
  notifier(fresh[0], fresh.length);
}

// Son et notifications. Les navigateurs ne les autorisent qu'après un clic.
// Les notifications arrivent tant que l'application est ouverte, même en
// arrière-plan. Application fermée, il faudrait un serveur d'envoi.
async function toggleAlerts() {
  if (sonActif()) await couperSon();
  else {
    await activerSon();
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
    if (window.Notification?.permission === "denied") showToast("Notifications refusées par le navigateur. Le son reste actif.");
  }
  els.soundBtn.setAttribute("aria-pressed", String(sonActif()));
  els.soundBtn.textContent = sonActif() ? "Couper les alertes" : "Activer les alertes";
  afficherGarde();
}

// « J'ai vu l'alerte » : l'alarme s'arrête sur tous les appareils.
async function marquer(liste) {
  try {
    await marquerVues(liste);
  } catch (err) {
    console.error(err);
    showToast(err?.code === "permission-denied" ? "Seul le surveillant de garde ou le super admin peut arrêter l'alarme." : "L'alarme n'a pas été arrêtée. Vérifiez le réseau.", "error");
  }
}

// Un signalement regroupé s'ouvre sur son signalement principal.
function ouvrirAlerte(id) {
  const e = state.evenements.find((x) => x.id === id || x.membres.some((m) => m.id === id));
  if (e) ouvrirSurCarte(e.id);
}

async function notifier(r, nombre) {
  if (!sonActif() || window.Notification?.permission !== "granted") return;
  const type = TYPES.find((t) => t.id === r.type)?.label || "Urgence";
  const titre = nombre > 1 ? `${nombre} nouveaux signalements` : `Nouveau signalement : ${type}`;
  const options = { body: [dangerDe(r).fiche, r.repere].filter(Boolean).join(", "), icon: "icons/icon-192.png", tag: r.id, requireInteraction: true };
  try {
    const sw = await navigator.serviceWorker?.getRegistration();
    if (sw) await sw.showNotification(titre, options);
    else new Notification(titre, options);
  } catch (err) {
    console.warn("Notification impossible :", err);
  }
}

function setLiveStatus(status) {
  els.liveIndicator.classList.toggle("error", status === "error");
  els.liveIndicator.innerHTML = `<span class="live-dot"></span> ${status === "error" ? "Hors ligne" : "En direct"}`;
}

function bindViewToggle() {
  els.viewToggle.querySelectorAll(".view-toggle-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const avant = state.view;
      state.view = btn.dataset.view;
      updateViewToggleUI();
      if (state.view === "stats" && avant !== "stats") ouvrirStats(els.stats, btn);
      requestAnimationFrame(() => map.invalidateSize());
    });
  });
  updateViewToggleUI();
}

function switchToMapView() {
  state.view = "map";
  updateViewToggleUI();
}

function ouvrirSurCarte(id) {
  if (state.filter !== "all") {
    state.filter = "all";
    renderFilters();
    renderList();
    renderMarkers(map, getFilteredReports(), state.admin);
  }
  switchToMapView();
  requestAnimationFrame(() => {
    map.invalidateSize();
    openReportPopup(map, id);
  });
}

function updateViewToggleUI() {
  els.viewToggle.querySelectorAll(".view-toggle-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === state.view);
  });
  els.panels.classList.toggle("hidden", state.view === "stats");
  els.stats.classList.toggle("hidden", state.view !== "stats");
  // Les filtres de la liste n'agissent pas sur le tableau de bord.
  els.filters.classList.toggle("hidden", state.view === "stats");
  if (state.view === "stats") afficherStats();
  els.list.classList.toggle("hidden", state.view !== "list");
  els.mapContainer.classList.toggle("hidden", state.view !== "map");
}

const FILTRES = {
  all: { label: "Tous", test: () => true },
  nouveau: { label: "Nouveaux", test: (r) => r.status === "nouveau" },
  encours: { label: "En cours", test: estEnCours },
  clos: { label: "Clôturés", test: estClos },
};

function getFilteredReports() {
  if (state.filter === "corbeille") return state.corbeille;
  return state.evenements.filter(FILTRES[state.filter].test);
}

function renderFilters() {
  const defs = Object.entries(FILTRES).map(([id, f]) => ({ id, label: f.label, n: state.evenements.filter(f.test).length }));
  if (state.corbeille.length) defs.push({ id: "corbeille", label: "Corbeille", n: state.corbeille.length });
  els.filters.innerHTML = defs
    .map(
      (f) =>
        `<button class="filter-btn ${f.id === state.filter ? "active" : ""}" data-filter="${f.id}">${f.label} · ${f.n}</button>`
    )
    .join("");
  els.filters.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter;
      renderFilters();
      renderList();
      renderMarkers(map, getFilteredReports(), state.admin);
    });
  });
}

const fiche = (r) => renderReportCard(r, { admin: state.admin });

// La liste arrive triée par gravité : un titre sépare chaque niveau.
function parRubrique(liste) {
  const rubriques = [
    ...DANGERS.map((d) => ({ id: d.id, titre: d.fiche, l: liste.filter((r) => !estClos(r) && dangerDe(r) === d) })),
    { id: "clos", titre: "Clôturés", l: liste.filter(estClos) },
  ];
  return rubriques
    .filter((x) => x.l.length)
    .map((x) => `<h3 class="rubrique ${x.id}"><i></i>${x.titre}<span>${x.l.length}</span></h3>${x.l.map(fiche).join("")}`)
    .join("");
}

function renderList() {
  if (state.loading) {
    els.list.innerHTML = `<div class="loading-row">Chargement des signalements…</div>`;
    return;
  }

  const filtered = getFilteredReports();

  if (filtered.length === 0) {
    els.list.innerHTML = `<div class="empty-row">Aucun signalement pour l'instant.</div>` + piedDeListe();
    brancherPied();
    return;
  }

  const dansCorbeille = state.filter === "corbeille";
  const vider = dansCorbeille && state.admin ? `<button type="button" class="outline-btn" id="vider-corbeille">Vider la corbeille</button>` : "";
  els.list.innerHTML = vider + (dansCorbeille ? filtered.map(fiche).join("") : parRubrique(filtered)) + piedDeListe();
  brancherPied();
  document.getElementById("vider-corbeille")?.addEventListener("click", () => effacer(state.corbeille));
  if (!dansCorbeille) filtered.forEach((r) => updateCaserneDistance(els.list, r));

  bindReportActions(els.list, (id) => filtered.find((r) => r.id === id));

  // "Voir l'itinéraire sur la carte" et "Ouvrir sur la carte" font la même
  // chose : basculer en vue carte et ouvrir le popup du signalement (ce qui
  // trace l'itinéraire automatiquement, voir popupopen dans map.js).
  els.list.querySelectorAll(".report-itineraire, .report-open-map").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchToMapView();
      requestAnimationFrame(() => {
        map.invalidateSize();
        openReportPopup(map, btn.dataset.reportId);
      });
    });
  });
}

// La liste ne charge que les signalements récents. Les plus anciens viennent
// sur demande, pour ménager la connexion des équipes.
function piedDeListe() {
  return state.fenetre
    ? `<div class="liste-pied">Signalements des ${state.fenetre} derniers jours, et toutes les alertes encore ouvertes. <button type="button" class="link-btn" id="plus-ancien">${state.fenetre < 90 ? "Voir les 90 derniers jours" : "Tout voir"}</button></div>`
    : "";
}

function brancherPied() {
  document.getElementById("plus-ancien")?.addEventListener("click", () => elargir(state.fenetre < 90 ? 90 : 0));
}
