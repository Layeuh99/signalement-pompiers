import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { auth, creerCompte, envoyerLienMotDePasse, changerMotDePasse } from "./auth.js";
import { libererSi, quiGarde } from "./garde.js";
import { escapeHtml, showToast } from "./utils.js";

const $ = (id) => document.getElementById(id);
const fiche = (uid) => doc(db, "pompiers", uid);
let membres = [];
let arreter = null;
let filtre = "tous";
let minuterieInfo = 0;

// Les messages flottants passent derrière une fenêtre ouverte : on écrit dedans.
function info(texte) {
  clearTimeout(minuterieInfo);
  $("equipe-info").textContent = texte;
  if (texte) minuterieInfo = setTimeout(() => ($("equipe-info").textContent = ""), 7000);
}

const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const DOUX = "cubic-bezier(0.2, 0.8, 0.2, 1)";

export const estActif = (p) => !!p && p.actif !== false;
export const ROLES = { pompier: "Pompier", surveillant: "Surveillant", admin: "Super admin" };
export const estAdmin = (p) => estActif(p) && p.role === "admin";

// Suit la fiche du compte connecté : un accès désactivé se ferme aussitôt.
export function suivreProfil(uid, onChange, onError) {
  return onSnapshot(fiche(uid), (s) => onChange(s.exists() ? s.data() : null), onError);
}

export const noterConnexion = () => updateDoc(fiche(auth.currentUser.uid), { derniereConnexion: serverTimestamp() });

export function messageErreur(err) {
  return (
    {
      "auth/invalid-email": "Cette adresse mail n'est pas valide.",
      "auth/missing-email": "Saisissez votre adresse mail.",
      "auth/email-already-in-use": "Un compte Firebase existe déjà avec cette adresse, hors de l'équipe. Il faut l'ajouter depuis la console Firebase.",
      "auth/too-many-requests": "Trop d'essais. Attendez quelques minutes.",
      "auth/quota-exceeded": "La limite de mails du jour est atteinte. Réessayez demain.",
      "auth/network-request-failed": "Pas de réseau. Réessayez.",
      "auth/invalid-credential": "Le mot de passe actuel est incorrect.",
      "auth/wrong-password": "Le mot de passe actuel est incorrect.",
      "auth/weak-password": "Ce mot de passe est trop simple.",
      "permission-denied": "Seul un administrateur peut faire cela.",
    }[err?.code] || "L'opération n'a pas abouti. Réessayez."
  );
}

// Désactive le bouton pendant l'envoi et affiche l'erreur éventuelle.
async function executer(bouton, zone, action) {
  bouton.disabled = true;
  zone.textContent = "";
  try {
    await action();
    return true;
  } catch (err) {
    console.error(err);
    zone.textContent = messageErreur(err);
    return false;
  } finally {
    bouton.disabled = false;
  }
}

export function initEquipe() {
  document.querySelectorAll("[data-fermer]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

  // ---------- Mon compte ----------
  $("compte-btn").addEventListener("click", () => {
    $("compte-form").reset();
    $("compte-erreur").textContent = "";
    $("compte-email").textContent = auth.currentUser.email;
    $("compte-identifiant").value = auth.currentUser.email;
    $("compte").showModal();
  });
  $("compte-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const [actuel, nouveau, encore] = ["compte-actuel", "compte-nouveau", "compte-encore"].map((id) => $(id).value);
    if (nouveau !== encore) return void ($("compte-erreur").textContent = "Les deux nouveaux mots de passe sont différents.");
    if (await executer($("compte-valider"), $("compte-erreur"), () => changerMotDePasse(actuel, nouveau))) {
      $("compte").close();
      showToast("Mot de passe changé.");
    }
  });

  // ---------- Équipe (administrateur) ----------
  $("equipe-titre").innerHTML = titreAnime("L'équipe", "de secours");
  $("equipe-btn").addEventListener("click", ouvrir);
  $("equipe-fermer").addEventListener("click", fermer);
  $("equipe").addEventListener("cancel", (e) => {
    e.preventDefault(); // la touche Échap passe par la même animation
    fermer();
  });
  $("equipe-ouvrir").addEventListener("click", () => deplier(!$("equipe-ajout").classList.contains("ouvert")));
  $("equipe-form").addEventListener("submit", relire);
  $("equipe-form").addEventListener("input", () => ($("equipe-erreur").textContent = ""));
  $("equipe-corriger").addEventListener("click", () => etape("saisie"));
  $("equipe-confirmer").addEventListener("click", inviter);
  $("equipe-recherche").addEventListener("input", afficherMembres);
  $("equipe-filtres").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    filtre = b.dataset.filtre;
    afficherMembres();
  });
  $("equipe-liste").addEventListener("click", agir);
}

const titreAnime = (noir, rouge) => {
  let i = 0;
  const lettres = (t) => t.split(" ").map((m) => `<span>${[...m].map((l) => `<i style="--i:${i++}">${l}</i>`).join("")}</span>`).join(" ");
  return `<span aria-hidden="true">${lettres(noir)} <em>${lettres(rouge)}</em></span>`;
};

// La page s'ouvre en cercle depuis le bouton touché, puis se referme vers lui.
function ouvrir() {
  const page = $("equipe");
  const b = $("equipe-btn").getBoundingClientRect();
  page.style.setProperty("--x", `${b.left + b.width / 2}px`);
  page.style.setProperty("--y", `${b.top + b.height / 2}px`);
  $("equipe-form").reset();
  etape("saisie");
  deplier(false);
  $("equipe-recherche").value = "";
  filtre = "tous";
  $("equipe-erreur").textContent = "";
  info("");
  $("equipe-liste").replaceChildren();
  page.classList.remove("sortie");
  page.classList.add("entree");
  setTimeout(() => page.classList.remove("entree"), 1700);
  page.showModal();
  page.scrollTop = 0;
  afficherMembres();
  arreter ??= onSnapshot(
    collection(db, "pompiers"),
    (s) => {
      membres = s.docs.map((d) => ({ ...d.data({ serverTimestamps: "estimate" }), uid: d.id }));
      membres.sort((a, b) => (a.nom || "").localeCompare(b.nom || "", "fr"));
      afficherMembres();
    },
    (err) => {
      arreter = null;
      $("equipe-erreur").textContent = messageErreur(err);
    }
  );
}

function fermer() {
  const page = $("equipe");
  if (page.classList.contains("sortie")) return;
  page.classList.add("sortie");
  setTimeout(() => {
    page.close();
    page.classList.remove("sortie");
  }, calme() ? 0 : 380);
}

function deplier(oui) {
  $("equipe-ajout").classList.toggle("ouvert", oui);
  $("equipe-ajout").querySelector(".eq-pli").inert = !oui;
  $("equipe-ouvrir").setAttribute("aria-expanded", oui);
  if (oui) $("equipe-nom").focus({ preventScroll: true });
}

function etape(id) {
  $("equipe-saisie").classList.toggle("hidden", id !== "saisie");
  $("equipe-relire").classList.toggle("hidden", id !== "relire");
}

// À la déconnexion, ou quand le compte perd ses droits d'administrateur.
export function fermerEquipe() {
  arreter?.();
  arreter = null;
  membres = [];
  demande = null;
  $("equipe-liste").replaceChildren();
  $("equipe").close();
}

// Une faute de frappe donnerait l'accès à un inconnu : on fait relire.
function relire(e) {
  e.preventDefault();
  info("");
  $("equipe-erreur").textContent = "";
  const email = $("equipe-email").value.trim().toLowerCase();
  if (membres.some((m) => m.email === email && !m.supprime)) {
    $("equipe-erreur").textContent = "Cette personne est déjà dans la liste.";
    return;
  }
  $("equipe-adresse").textContent = email;
  etape("relire");
}

async function inviter() {
  const bouton = $("equipe-confirmer");
  const nom = $("equipe-nom").value.trim();
  const email = $("equipe-email").value.trim().toLowerCase();
  const role = $("equipe-form").elements["equipe-role"].value;
  const ajoute = await executer(bouton, $("equipe-erreur"), async () => {
    try {
      await creerCompte(email, (uid) =>
        setDoc(fiche(uid), { nom, email, role, actif: true, creeLe: serverTimestamp(), creePar: auth.currentUser.email })
      );
    } catch (err) {
      // Pompier supprimé puis rajouté : son compte Firebase existe encore.
      const ancien = membres
        .filter((m) => m.email === email && m.supprime)
        .sort((x, y) => (y.creeLe?.toMillis() || 0) - (x.creeLe?.toMillis() || 0))[0];
      if (err?.code !== "auth/email-already-in-use" || !ancien) throw err;
      await updateDoc(fiche(ancien.uid), { nom, role, actif: true, supprime: false });
    }
  });
  if (!ajoute) return etape("saisie");
  const envoye = await executer(bouton, $("equipe-erreur"), () => envoyerLienMotDePasse(email));
  if (envoye) {
    const m = membres.find((x) => x.email === email && !x.supprime);
    volerMail(bouton, m && carte(m.uid));
    info(`Mail envoyé à ${email}. Il peut arriver dans les courriers indésirables : prévenez ${nom}.`);
  } else $("equipe-erreur").textContent += " Le compte est créé : utilisez « Renvoyer le mail ».";
  $("equipe-form").reset();
  etape("saisie");
  deplier(false);
}

const carte = (uid) => $("equipe-liste").querySelector(`li[data-membre="${uid}"]`);

// Une enveloppe part du bouton vers la carte du compte.
function volerMail(depart, arrivee) {
  if (calme()) return;
  const a = depart.getBoundingClientRect();
  const b = arrivee?.getBoundingClientRect() || { left: innerWidth, top: -80, width: 0, height: 0 };
  const env = document.createElement("div");
  env.className = "eq-enveloppe";
  env.innerHTML = '<svg viewBox="0 0 64 46" aria-hidden="true"><rect x="1" y="1" width="62" height="44" rx="6" fill="#D62828"/><path d="M4 6l28 21L60 6" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  $("equipe").append(env);
  const [x0, y0] = [a.left + a.width / 2 - 32, a.top + a.height / 2 - 23];
  const [x1, y1] = [b.left + b.width / 2 - 32, b.top + b.height / 2 - 23];
  const pas = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return {
      transform: `translate(${x0 + (x1 - x0) * t}px, ${y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 110}px) rotate(${Math.sin(t * Math.PI) * -14}deg) scale(${t < 0.15 ? 0.4 + t * 4 : 1 - (t - 0.15) * 0.5})`,
      opacity: t > 0.9 ? 0 : 1,
    };
  });
  env.animate(pas, { duration: 900, easing: "cubic-bezier(0.45, 0, 0.3, 1)" }).finished.finally(() => {
    env.remove();
    arrivee?.animate([{ transform: "scale(1)" }, { transform: "scale(1.03)" }, { transform: "scale(1)" }], { duration: 360, easing: DOUX });
  });
}

const DEMANDES = {
  desactiver: { question: (m) => `Désactiver ${m.nom} ?`, detail: "Il perd l'accès tout de suite. Vous pourrez le réactiver.", oui: "Désactiver" },
  supprimer: { question: (m) => `Supprimer ${m.nom} ?`, detail: "Il perd l'accès et quitte la liste. Pour le reprendre, il faudra l'ajouter de nouveau.", oui: "Supprimer" },
};
let demande = null; // { uid, action } : confirmation affichée dans la carte

async function agir(e) {
  const bouton = e.target.closest("button[data-action]");
  const m = membres.find((x) => x.uid === bouton?.dataset.uid);
  if (!m) return;
  info("");
  const action = bouton.dataset.action;
  if (action === "mail") {
    if (await executer(bouton, $("equipe-erreur"), () => envoyerLienMotDePasse(m.email))) {
      volerMail(bouton);
      info(`Mail envoyé à ${m.email}.`);
    }
    return;
  }
  if (action === "annuler" || (DEMANDES[action] && !("confirme" in bouton.dataset))) {
    demande = action === "annuler" ? null : { uid: m.uid, action };
    afficherMembres();
    if (demande) carte(m.uid)?.querySelector('[data-action="annuler"]')?.focus();
    return;
  }
  if ((action === "pompier" || action === "surveillant") && action === (m.role || "pompier")) return;
  const { champs, fait } = {
    desactiver: { champs: { actif: false }, fait: `Compte de ${m.nom} désactivé.` },
    reactiver: { champs: { actif: true }, fait: `Compte de ${m.nom} réactivé.` },
    surveillant: { champs: { role: "surveillant" }, fait: `${m.nom} est maintenant surveillant.` },
    pompier: { champs: { role: "pompier" }, fait: `${m.nom} est maintenant pompier.` },
    supprimer: { champs: { actif: false, supprime: true }, fait: `Compte de ${m.nom} supprimé.` },
  }[action];
  demande = null;
  const reussi = await executer(bouton, $("equipe-erreur"), () => {
    const batch = writeBatch(db);
    batch.update(fiche(m.uid), champs);
    if (action !== "surveillant" && action !== "reactiver") libererSi(m.uid, batch);
    return batch.commit();
  });
  if (reussi) info(fait);
  else afficherMembres();
}

// Le mail de Firebase parle de réinitialisation et arrive parfois dans les
// indésirables : ce message prévient le pompier de ce qu'il va recevoir.
function lienWhatsApp(m) {
  const site = `${location.origin}${location.pathname}#pompiers`;
  const texte = `Bonjour ${m.nom},

Je vous ai ajouté à l'Espace pompiers de l'application Alerte Secours.

Vous allez recevoir un mail intitulé « Réinitialisez votre mot de passe ». Regardez aussi dans les courriers indésirables. Ouvrez son lien pour choisir votre mot de passe.

Connectez-vous ensuite avec votre adresse mail (${m.email}) :
${site}

Le lien du mail est valable une heure. S'il a expiré, appuyez sur « Mot de passe oublié ? ».`;
  return `https://wa.me/?text=${encodeURIComponent(texte)}`;
}

const ETATS = {
  actif: "Actif",
  attente: "En attente",
  desactive: "Désactivé",
};
const etatDe = (m) => (!estActif(m) ? "desactive" : m.derniereConnexion || m.role === "admin" ? "actif" : "attente");

const FILTRES = {
  tous: ["Comptes", "users", () => true],
  surveillant: ["Surveillants", "shield-check", (m) => m.role === "surveillant" && estActif(m)],
  attente: ["En attente", "mail", (m) => etatDe(m) === "attente"],
  desactive: ["Désactivés", "user-x", (m) => etatDe(m) === "desactive"],
};

// N'écrit que ce qui a changé : les animations en cours ne sont pas coupées.
function ecrire(el, html) {
  if (el.dataset.html === html) return false;
  el.dataset.html = html;
  el.innerHTML = html;
  return true;
}

function compter(el, n) {
  const de = Number(el.dataset.n || 0);
  if (el.dataset.n === String(n)) return;
  el.dataset.n = n;
  if (calme()) return void (el.textContent = n);
  const debut = performance.now();
  const pas = (t) => {
    if (el.dataset.n !== String(n)) return;
    const p = Math.min(1, (t - debut) / 700);
    el.textContent = Math.round(de + (n - de) * (1 - (1 - p) ** 3));
    if (p < 1) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}

const initiales = (nom) => (nom || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
const simple = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function afficherMembres() {
  if (!$("equipe").open) return;
  const presents = membres.filter((m) => !m.supprime);
  afficherGardien();

  // Les chiffres servent aussi de filtres.
  const zone = $("equipe-filtres");
  if (!zone.children.length) {
    zone.innerHTML = Object.entries(FILTRES)
      .map(([id, [nom, icone]], i) => `<button type="button" data-filtre="${id}" style="--i:${i}"><span><i data-lucide="${icone}"></i>${nom}</span><b></b></button>`)
      .join("");
  }
  [...zone.children].forEach((b) => {
    compter(b.querySelector("b"), presents.filter(FILTRES[b.dataset.filtre][2]).length);
    b.setAttribute("aria-pressed", b.dataset.filtre === filtre);
  });

  const cherche = simple($("equipe-recherche").value.trim());
  const visibles = presents.filter((m) => FILTRES[filtre][2](m) && simple(`${m.nom} ${m.email}`).includes(cherche));
  placer(visibles);
}

function afficherGardien() {
  const g = quiGarde();
  const h = g?.depuis?.toDate ? g.depuis.toDate().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "";
  const zone = $("equipe-garde");
  zone.classList.toggle("vide", !g?.uid);
  ecrire(
    zone,
    g?.uid
      ? `<div class="eq-ondes"><i></i><i></i><span>${escapeHtml(initiales(g.nom))}</span></div><div><small>De garde${h ? ` depuis ${h}` : ""}</small><b>${escapeHtml(g.nom)}</b></div>`
      : `<div class="eq-ondes"><span><i data-lucide="shield-alert"></i></span></div><div><small>Garde</small><b>Personne n'est de garde</b></div>`
  );
}

// Pose les cartes. Celles qui changent de place glissent, les nouvelles montent.
function placer(visibles) {
  const liste = $("equipe-liste");
  const anciennes = new Map([...liste.children].filter((li) => li.dataset.membre).map((li) => [li.dataset.membre, li]));
  const avant = new Map([...anciennes].map(([uid, li]) => [uid, li.getBoundingClientRect()]));
  const lis = visibles.map((m) => remplir(anciennes.get(m.uid) || nouvelleCarte(m.uid), m));
  if (!lis.length) {
    const vide = document.createElement("li");
    vide.className = "vide";
    vide.textContent = membres.length ? "Aucun compte ne correspond." : "Chargement des comptes…";
    lis.push(vide);
  }
  const actif = document.activeElement;
  // Ne déplace que le nécessaire, pour garder le focus et les animations.
  [...liste.children].forEach((li) => lis.includes(li) || li.remove());
  lis.forEach((li, i) => liste.children[i] !== li && liste.insertBefore(li, liste.children[i] || null));
  if (actif?.isConnected && actif !== document.activeElement) actif.focus({ preventScroll: true });
  if (calme()) return;
  let rang = 0;
  const attendre = $("equipe").classList.contains("entree") ? 420 : 0;
  lis.forEach((li) => {
    const a = avant.get(li.dataset.membre);
    if (!a) {
      li.animate([{ opacity: 0, transform: "translateY(34px) scale(0.96)" }, { opacity: 1, transform: "none" }], {
        duration: 520, delay: attendre + Math.min(rang++, 10) * 55, easing: DOUX, fill: "backwards",
      });
      return;
    }
    const b = li.getBoundingClientRect();
    const [dx, dy] = [a.left - b.left, a.top - b.top];
    if (dx || dy) li.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 480, easing: DOUX });
  });
}

function nouvelleCarte(uid) {
  const li = document.createElement("li");
  li.dataset.membre = uid;
  li.innerHTML = `<div class="eq-id"></div><div class="eq-role" role="group"><i></i>
    <button type="button" data-action="pompier" data-uid="${uid}">Pompier</button><button type="button" data-action="surveillant" data-uid="${uid}">Surveillant</button></div>
    <div class="eq-pied"></div>`;
  return li;
}

function remplir(li, m) {
  const jour = (t) => t.toDate().toLocaleDateString("fr-FR");
  const etat = etatDe(m);
  const admin = m.role === "admin";
  const garde = quiGarde()?.uid === m.uid;
  const action = (id, texte, classe = "", plus = "") =>
    `<button type="button" class="membre-btn ${classe}" data-action="${id}" data-uid="${m.uid}" ${plus}>${texte}</button>`;
  li.className = `eq-carte ${admin ? "admin" : m.role === "surveillant" ? "surveillant" : "pompier"} ${etat}`;
  ecrire(
    li.querySelector(".eq-id"),
    `<span class="eq-avatar ${garde ? "gardien" : ""}">${escapeHtml(initiales(m.nom))}</span>
     <div><b>${escapeHtml(m.nom || "Sans nom")}</b><span>${escapeHtml(m.email || "Adresse mail inconnue")}</span></div>
     <span class="etat ${admin ? "admin" : garde ? "gardien" : etat}">${admin ? "Super admin" : garde ? "De garde" : ETATS[etat]}</span>`
  );
  const role = li.querySelector(".eq-role");
  role.classList.toggle("hidden", admin || etat === "desactive");
  role.setAttribute("aria-label", `Fonction de ${m.nom}`);
  role.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.action === (m.role || "pompier")));

  const d = demande?.uid === m.uid && DEMANDES[demande.action];
  const dates = [
    m.creeLe && `Ajouté le ${jour(m.creeLe)}`,
    m.derniereConnexion ? `Dernière connexion le ${jour(m.derniereConnexion)}` : !admin && "Jamais connecté",
  ].filter(Boolean);
  const boutons = admin
    ? []
    : [
        etat !== "desactive" && m.email && action("mail", "Renvoyer le mail"),
        etat === "attente" && m.email && `<a class="membre-btn" target="_blank" rel="noopener noreferrer" href="${escapeHtml(lienWhatsApp(m))}">WhatsApp</a>`,
        etat === "desactive" ? action("reactiver", "Réactiver") : action("desactiver", "Désactiver"),
        action("supprimer", "Supprimer", "danger"),
      ].filter(Boolean);
  ecrire(
    li.querySelector(".eq-pied"),
    d
      ? `<div class="eq-demande"><b>${escapeHtml(d.question(m))}</b><p>${d.detail}</p><div>${action("annuler", "Annuler")}${action(demande.action, d.oui, "plein", "data-confirme")}</div></div>`
      : `<p>${dates.join(". ")}</p>${boutons.length ? `<div class="membre-actions">${boutons.join("")}</div>` : ""}`
  );
  return li;
}
