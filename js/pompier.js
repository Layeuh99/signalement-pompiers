import { sauvegarder } from "./sauvegarde.js";
import { subscribeToReports, marquerVues, definirAuteurVue } from "./reports.js";
import { renderReportCard, basculerPlus, updateCaserneDistance } from "./reportCard.js";
import { initMap, renderMarkers, openReportPopup } from "./map.js";
import { TYPES, dangerDe, estClos } from "./constants.js";
import { showToast, timeAgo } from "./utils.js";
import { ecrire, placer, initiales, calme, DOUX } from "./anim.js";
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
  filter: "ouvertes", // ouvertes | clos | corbeille
  view: "list", // list | map | stats | moi
};

const depliees = new Set(); // alertes ouvertes dans la liste
const plusOuverts = new Set(); // et celles dont « Plus » est ouvert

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
  els.colonne = document.getElementById("reports-colonne");
  els.pied = document.getElementById("liste-pied");
  els.moi = document.getElementById("pompier-moi");
  els.viewToggle = document.getElementById("view-toggle");
  els.mapContainer = document.getElementById("pompier-map");
  els.panels = document.querySelector(".pompier-panels");
  els.stats = document.getElementById("pompier-stats");
  els.liveIndicator = document.getElementById("live-indicator");

  initFiche();
  definirAuteurVue(() => (peutArreter() ? monNom() : null));
  initAlarme({ ouvrir: ouvrirAlerte, marquer, peutArreter, activer: () => sonActif() || toggleAlerts() });
  initGarde({ surChangement: () => (afficherAlarme(), afficherMembres()), sonActif, activerSon: () => sonActif() || toggleAlerts(), basculerSon: toggleAlerts });
  initEquipe();
  els.equipeBtn = document.getElementById("equipe-btn");
  els.sauvegardeBtn = document.getElementById("sauvegarde-btn");
  els.sauvegardeBtn.addEventListener("click", sauvegarder);
  document.getElementById("oubli-btn").addEventListener("click", motDePasseOublie);
  document.getElementById("moi-son").addEventListener("click", toggleAlerts);
  els.moi.querySelectorAll("[data-aller]").forEach((b) => b.addEventListener("click", () => (filtrer(b.dataset.aller), allerA("list"))));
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
  document.getElementById("corbeille-btn").addEventListener("click", () => {
    filtrer("corbeille");
    allerA("list");
  });
  els.list.addEventListener("click", surClicListe);
  setInterval(() => els.list.querySelectorAll("[data-heure]").forEach((e) => (e.textContent = timeAgo(Number(e.dataset.heure)))), 20000);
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
    document.body.classList.toggle("connecte", !!user);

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
        els.session.textContent = profil?.nom || user.email;
        document.getElementById("moi-role").textContent = ROLES[profil?.role] || "Pompier";
        document.getElementById("moi-email").textContent = user.email;
        document.getElementById("moi-avatar").textContent = initiales(profil?.nom || user.email);
        state.admin = estAdmin(profil);
        els.equipeBtn.classList.toggle("hidden", !state.admin);
        els.sauvegardeBtn.classList.toggle("hidden", !state.admin);
        if (!estAdmin(profil)) fermerEquipe();
        if (estActif(profil)) {
          suivreGarde(user.uid, profil);
          initDashboard();
        } else {
          fermerAcces();
          els.list.innerHTML = ACCES_REFUSE;
          allerA("list");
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
  els.sauvegardeBtn.classList.add("hidden");
  state.reports = [];
  state.evenements = [];
  state.corbeille = [];
  state.filter = "ouvertes";
  state.view = "list";
  depliees.clear();
  plusOuverts.clear();
  oublierPhotos();
  els.stats.innerHTML = "";
  state.loading = true;
  knownIds = null;
  document.title = PAGE_TITLE;
  els.list.replaceChildren();
  ecrire(els.pied, "");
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
      const premiere = state.loading;
      announceNew(reports, recus);
      majAlarme(recus);
      state.reports = reports;
      state.evenements = organiser(reports);
      state.corbeille = organiser(recus.filter((r) => r.corbeille));
      if (!state.corbeille.length && state.filter === "corbeille") state.filter = "ouvertes";
      state.loading = false;
      // À la première lecture, l'alerte grave que personne n'a prise s'ouvre seule.
      const tete = state.evenements[0];
      if (premiere && tete?.status === "nouveau" && dangerDe(tete).id === "oui") depliees.add(tete.id);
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
  fresh.filter((r) => dangerDe(r).id === "oui").forEach((r) => depliees.add(r.id));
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
  afficherGarde();
  afficherMoi();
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
  els.viewToggle.querySelectorAll(".view-toggle-btn").forEach((btn) => btn.addEventListener("click", () => allerA(btn.dataset.view, btn)));
  updateViewToggleUI();
}

function allerA(vue, bouton) {
  const avant = state.view;
  state.view = vue;
  updateViewToggleUI();
  if (vue === "stats" && avant !== "stats") ouvrirStats(els.stats, bouton);
  if (vue === "moi" && avant !== "moi") {
    afficherMoi(true);
    if (!calme()) [...els.moi.children].forEach((e, i) => e.animate([{ opacity: 0, transform: "translateY(26px)" }, { opacity: 1, transform: "none" }], { duration: 480, delay: i * 55, easing: DOUX, fill: "backwards" }));
  }
  if (vue !== avant) {
    window.scrollTo(0, 0);
    const page = { list: els.panels, map: els.panels }[vue];
    if (page && !calme()) page.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { duration: 340, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  }
  requestAnimationFrame(() => map?.invalidateSize());
}

function ouvrirSurCarte(id) {
  const r = state.evenements.find((x) => x.id === id);
  if (r) filtrer(estClos(r) ? "clos" : "ouvertes");
  allerA("map");
  requestAnimationFrame(() => {
    map.invalidateSize();
    openReportPopup(map, id);
  });
}

function updateViewToggleUI() {
  const vue = state.view;
  els.dashboard.dataset.vue = vue;
  const boutons = [...els.viewToggle.querySelectorAll(".view-toggle-btn")];
  boutons.forEach((btn) => btn.toggleAttribute("aria-current", btn.dataset.view === vue));
  els.viewToggle.style.setProperty("--rang", boutons.findIndex((b) => b.dataset.view === vue));
  const alertes = vue === "list" || vue === "map";
  els.panels.classList.toggle("hidden", !alertes);
  document.getElementById("esp-barre").classList.toggle("hidden", !alertes);
  els.stats.classList.toggle("hidden", vue !== "stats");
  els.moi.classList.toggle("hidden", vue !== "moi");
  els.colonne.classList.toggle("hidden", vue !== "list");
  els.mapContainer.classList.toggle("hidden", vue !== "map");
  if (vue === "stats") afficherStats();
}

// Page « Moi » : chiffres du moment et état de la sonnerie.
function afficherMoi(animer = false) {
  const ouvertes = state.evenements.filter((r) => !estClos(r));
  const n = { ouvertes: ouvertes.length, danger: ouvertes.filter((r) => dangerDe(r).id === "oui").length, closes: state.evenements.length - ouvertes.length };
  for (const [cle, valeur] of Object.entries(n)) {
    const el = document.getElementById(`moi-${cle}`);
    cancelAnimationFrame(el.trame);
    if (!animer || calme() || !valeur) {
      el.textContent = valeur;
      continue;
    }
    const debut = performance.now();
    const pas = (t) => {
      const p = Math.min(1, Math.max(0, (t - debut) / 700));
      el.textContent = Math.round(valeur * (1 - (1 - p) ** 3));
      if (p < 1) el.trame = requestAnimationFrame(pas);
    };
    el.trame = requestAnimationFrame(pas);
  }
  const son = sonActif();
  document.getElementById("moi-son").setAttribute("aria-checked", son);
  document.getElementById("moi-son-etat").textContent = son ? "Activée tant que l'application est ouverte" : "Coupée sur cet appareil";
}

const FILTRES = {
  ouvertes: { label: "Ouvertes", test: (r) => !estClos(r) },
  clos: { label: "Clôturées", test: estClos },
};

function getFilteredReports() {
  if (state.filter === "corbeille") return state.corbeille;
  return state.evenements.filter(FILTRES[state.filter].test);
}

function filtrer(id) {
  state.filter = id;
  renderFilters();
  renderList();
  renderMarkers(map, getFilteredReports(), state.admin);
}

function renderFilters() {
  const n = (f) => state.evenements.filter(f.test).length;
  const defs = Object.entries(FILTRES).map(([id, f]) => ({ id, label: f.label, n: n(f) }));
  if (state.filter === "corbeille") defs.push({ id: "corbeille", label: "Corbeille", n: state.corbeille.length });
  if (
    ecrire(
      els.filters,
      defs.map((f) => `<button type="button" class="filter-btn ${f.id === state.filter ? "active" : ""}" data-filter="${f.id}" aria-pressed="${f.id === state.filter}">${f.label} <b>${f.n}</b></button>`).join("")
    )
  )
    els.filters.querySelectorAll(".filter-btn").forEach((btn) => btn.addEventListener("click", () => filtrer(btn.dataset.filter)));
  const nouveaux = state.evenements.filter((r) => r.status === "nouveau").length;
  const nombre = document.getElementById("nav-nombre");
  nombre.textContent = nouveaux;
  nombre.classList.toggle("hidden", !nouveaux);
  document.getElementById("corbeille-nombre").textContent = state.corbeille.length || "";
  afficherMoi();
}

const parIdentifiant = (id) => state.evenements.find((r) => r.id === id) || state.corbeille.find((r) => r.id === id);

// Pose les alertes. Seules celles qui ont changé sont redessinées : une alerte
// ouverte le reste, et les autres glissent à leur nouvelle place.
function renderList() {
  if (state.loading) return;
  const visibles = getFilteredReports();
  const anciennes = new Map([...els.list.children].filter((e) => e.dataset.alerte).map((e) => [e.dataset.alerte, e]));
  const lignes = visibles.map((r) => {
    let el = anciennes.get(r.id);
    if (!el) {
      el = document.createElement("div");
      el.dataset.alerte = r.id;
    }
    if (ecrire(el, renderReportCard(r, { admin: state.admin }))) {
      bindReportActions(el, parIdentifiant);
      el.querySelectorAll(".report-itineraire").forEach((b) => b.addEventListener("click", () => ouvrirSurCarte(r.id)));
      if (plusOuverts.has(r.id)) {
        const plus = el.querySelector("[data-plus]");
        if (plus) basculerPlus(plus, true);
      }
      if (depliees.has(r.id)) deplier(el, r, true);
    }
    return el;
  });
  if (!lignes.length) {
    const vide = document.createElement("div");
    vide.className = "empty-row";
    vide.innerHTML = {
      ouvertes: `<i data-lucide="circle-check"></i><b>Aucune alerte ouverte</b>Les nouvelles alertes arrivent ici.`,
      clos: `<b>Aucune alerte clôturée</b>sur la période chargée.`,
      corbeille: `<b>La corbeille est vide.</b>`,
    }[state.filter];
    lignes.push(vide);
  }
  if (!els.list.querySelector("[data-alerte], .empty-row")) els.list.replaceChildren();
  placer(els.list, lignes);

  const vider = state.filter === "corbeille" && state.admin && state.corbeille.length;
  if (ecrire(els.pied, (vider ? `<button type="button" class="outline-btn" id="vider-corbeille">Vider la corbeille</button>` : "") + piedDeListe())) {
    brancherPied();
    document.getElementById("vider-corbeille")?.addEventListener("click", () => effacer(state.corbeille));
  }
}

function deplier(el, r, oui) {
  const carte = el.querySelector(".al");
  const pli = el.querySelector(".al-detail");
  carte.classList.toggle("ouvert", oui);
  pli.classList.toggle("ouvert", oui);
  pli.inert = !oui;
  el.querySelector(".al-tete").setAttribute("aria-expanded", oui);
  if (oui && !r.corbeille) updateCaserneDistance(el, r);
}

function surClicListe(e) {
  const tete = e.target.closest("[data-deplier]");
  if (tete) {
    const id = tete.dataset.deplier;
    const oui = !depliees.has(id);
    depliees[oui ? "add" : "delete"](id);
    return deplier(tete.closest("[data-alerte]"), parIdentifiant(id), oui);
  }
  const plus = e.target.closest("[data-plus]");
  if (plus) plusOuverts[basculerPlus(plus) ? "add" : "delete"](plus.dataset.plus);
}

// La liste ne charge que les signalements récents. Les plus anciens viennent
// sur demande, pour ménager la connexion des équipes.
function piedDeListe() {
  if (!state.fenetre || state.filter === "ouvertes") return "";
  return `<div class="liste-pied">Signalements des ${state.fenetre} derniers jours. <button type="button" class="link-btn" id="plus-ancien">${state.fenetre < 90 ? "Voir les 90 derniers jours" : "Tout voir"}</button></div>`;
}

function brancherPied() {
  document.getElementById("plus-ancien")?.addEventListener("click", () => elargir(state.fenetre < 90 ? 90 : 0));
}
