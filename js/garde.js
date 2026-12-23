// La garde : une seule personne surveille les alertes à un moment donné. Elle
// passe la garde à un collègue, qui doit l'accepter. Tant qu'il n'a pas répondu,
// la première personne reste de garde. Chaque changement est inscrit dans
// l'historique (collection "gardes"), que personne ne peut modifier.
import {
  collection, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, writeBatch,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { ecrire } from "./anim.js";
import { escapeHtml, showToast } from "./utils.js";

const $ = (id) => document.getElementById(id);
const ACTUELLE = doc(db, "garde", "actuelle");
const LIBRE = { uid: "", nom: "", depuis: null, vers: "", versNom: "" };

let moi = null; // { uid, nom, role }
let garde = null; // null tant que l'état n'est pas connu
let arreter = null;
let surChangement = () => {};
let activerSon = () => {};
let basculerSon = () => {};
let sonActif = () => false;

const peutGarder = () => moi?.role === "surveillant" || moi?.role === "admin";
export const jeSuisDeGarde = () => !!garde?.uid && garde.uid === moi?.uid;
export const peutArreter = () => moi?.role === "admin" || (moi?.role === "surveillant" && jeSuisDeGarde());
export const quiGarde = () => garde;
export const monNom = () => moi?.nom || "";

export function initGarde(o) {
  ({ surChangement, activerSon, basculerSon, sonActif } = o);
  $("garde").addEventListener("click", surClic);
  $("garde-choix").addEventListener("click", proposer);
}

export function suivreGarde(uid, profil) {
  moi = { uid, nom: profil.nom || "", role: profil.role || "pompier" };
  afficherGarde();
  surChangement();
  arreter ??= onSnapshot(
    ACTUELLE,
    (s) => {
      const avant = garde;
      garde = s.exists() ? { ...LIBRE, ...s.data({ serverTimestamps: "estimate" }) } : LIBRE;
      if (garde.vers === moi?.uid && avant?.vers !== moi.uid) showToast(`${garde.nom} vous passe la garde. Acceptez ou refusez.`, "error");
      if (avant?.uid === moi?.uid && avant?.vers && garde.uid === moi.uid && !garde.vers && !annulee) showToast(`${avant.versNom} n'a pas pris la garde. Vous restez de garde.`, "error");
      if (avant?.uid === moi?.uid && moi && garde.uid && garde.uid !== moi.uid) showToast(`${garde.nom} a pris la garde.`);
      annulee = false;
      afficherGarde();
      surChangement();
    },
    (err) => {
      console.error(err);
      arreter = null;
    }
  );
}
let annulee = false;

export function quitterGarde() {
  arreter?.();
  arreter = null;
  moi = garde = null;
  depliee = false;
  ecrire($("garde"), "");
  $("garde-dialogue").close();
}

function inscrire(batch, type, uid, nom) {
  const entree = doc(collection(db, "gardes"));
  batch.set(ACTUELLE, { ...LIBRE, uid, nom, depuis: serverTimestamp(), entree: entree.id });
  batch.set(entree, { type, uid, nom, de: garde?.nom || "", par: moi.nom, heure: serverTimestamp() });
}

// Quand un compte de garde perd ses droits, la garde devient libre dans le même envoi.
export function libererSi(uid, batch) {
  if (garde?.uid === uid) inscrire(batch, "fin", "", "");
}

function depuis(t) {
  if (!t?.toDate) return "";
  const d = t.toDate();
  const h = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `depuis ${h}` : `depuis le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} à ${h}`;
}

let depliee = false;

// Une ligne : qui est de garde, et si le son est activé. Le reste est replié.
// Une demande ou une garde vide reste ouverte : elle attend une réponse.
export function afficherGarde() {
  const zone = $("garde");
  if (!moi || !garde) return void ecrire(zone, "");
  const b = (action, texte, icone, fort) => `<button type="button" class="${fort ? "garde-fort" : ""}" data-garde="${action}"><i data-lucide="${icone}"></i>${texte}</button>`;
  const mienne = jeSuisDeGarde();
  const son = sonActif();
  const boutons = [];
  let titre;
  let detail = depuis(garde.depuis);
  let etat = "";
  if (garde.uid && garde.vers === moi.uid) {
    titre = `${escapeHtml(garde.nom)} vous passe la garde`;
    detail = "Acceptez ou refusez";
    etat = "demande";
    boutons.push(b("prendre", "Accepter la garde", "check", true), b("refuser", "Refuser", "x"));
  } else if (mienne) {
    titre = "Vous êtes de garde";
    etat = "mienne";
    if (garde.vers) {
      detail = `En attente de la réponse de ${escapeHtml(garde.versNom)}`;
      boutons.push(b("annuler", "Annuler la demande", "x"));
    } else boutons.push(b("passer", "Passer la garde", "arrow-right-left", true));
    if (moi.role === "admin") boutons.push(b("terminer", "Terminer la garde", "log-out"));
  } else if (garde.uid) {
    titre = `De garde : ${escapeHtml(garde.nom)}`;
    if (moi.role === "admin") boutons.push(b("prendre", "Prendre la garde", "shield-check"));
  } else {
    titre = "Personne n'est de garde";
    detail = peutGarder() ? "" : "Prévenez un surveillant";
    etat = "vide";
    if (peutGarder()) boutons.push(b("prendre", "Prendre la garde", "shield-check", true));
  }
  if (peutGarder()) boutons.push(b("historique", "Historique", "history"));
  if (son) boutons.push(b("son", "Couper les alertes", "volume-x"));
  const imposee = etat === "demande" || (etat === "vide" && peutGarder());
  const ouverte = boutons.length > 0 && (imposee || depliee);
  zone.className = `garde ${etat} ${ouverte ? "ouverte" : ""}`;
  // La structure reste en place : seul le pli s'anime.
  if (!zone.querySelector(".garde-ligne")) ecrire(zone, `<div class="garde-ligne"></div><div class="al-pli garde-pli"><div><div class="garde-boutons"></div></div></div>`);
  const pli = zone.querySelector(".garde-pli");
  pli.classList.toggle("ouvert", ouverte);
  pli.inert = !ouverte;
  ecrire(
    zone.querySelector(".garde-ligne"),
    `<button type="button" class="garde-resume" data-garde="deplier" aria-expanded="${ouverte}" ${imposee || !boutons.length ? "disabled" : ""}>
      <i data-lucide="${etat === "vide" ? "shield-alert" : "shield-check"}"></i>
      <span><b>${titre}</b><small>${detail}${son ? `${detail ? ", " : ""}son activé` : ""}</small></span>
      ${imposee || !boutons.length ? "" : `<i data-lucide="chevron-down" class="al-fleche"></i>`}
    </button>
    ${son || etat === "demande" ? "" : `<button type="button" class="garde-son" data-garde="son"><i data-lucide="bell-ring"></i>Activer le son</button>`}`
  );
  ecrire(zone.querySelector(".garde-boutons"), boutons.join(""));
}

async function envoyer(bouton, action) {
  bouton.disabled = true;
  try {
    await action();
    return true;
  } catch (err) {
    console.error(err);
    showToast(err?.code === "permission-denied" ? "La garde vient de changer. Regardez qui est de garde." : "L'opération n'a pas abouti. Réessayez.", "error");
    return false;
  } finally {
    bouton.disabled = false;
  }
}

async function changer(type, uid, nom) {
  const batch = writeBatch(db);
  inscrire(batch, type, uid, nom);
  await batch.commit();
}

async function surClic(e) {
  const bouton = e.target.closest("[data-garde]");
  if (!bouton) return;
  const action = bouton.dataset.garde;
  if (action === "deplier") {
    depliee = !depliee;
    return afficherGarde();
  }
  if (action === "son") return basculerSon();
  if (action === "prendre") {
    const invite = garde.vers === moi.uid;
    if (garde.uid && !invite && !confirm(`Prendre la garde à la place de ${garde.nom} ?`)) return;
    activerSon(); // pendant l'appui, sinon le navigateur refuse le son
    await envoyer(bouton, () => changer(garde.uid ? "releve" : "prise", moi.uid, moi.nom));
  } else if (action === "refuser" || action === "annuler") {
    annulee = action === "annuler";
    await envoyer(bouton, () => updateDoc(ACTUELLE, { vers: "", versNom: "" }));
  } else if (action === "terminer") {
    if (confirm("Terminer la garde ?\n\nPersonne ne sera de garde. Les alertes continueront de sonner chez tous les pompiers.")) await envoyer(bouton, () => changer("fin", "", ""));
  } else return ouvrirDialogue(action);
  depliee = false;
  afficherGarde();
}

// Une seule fenêtre : le choix du collègue ou l'historique.
async function ouvrirDialogue(action) {
  const passer = action === "passer";
  $("garde-titre").textContent = passer ? "Passer la garde" : "Historique des gardes";
  $("garde-aide").textContent = passer ? "Choisissez un collègue. Vous restez de garde tant qu'il n'a pas accepté." : "Les 50 derniers changements.";
  $("garde-choix").innerHTML = `<li class="vide">Chargement…</li>`;
  $("garde-dialogue").showModal();
  try {
    $("garde-choix").innerHTML = passer ? await listeSurveillants() : await listeHistorique();
  } catch (err) {
    console.error(err);
    $("garde-choix").innerHTML = `<li class="vide">La liste n'a pas pu être chargée. Vérifiez le réseau.</li>`;
  }
}

async function listeSurveillants() {
  const s = await getDocs(query(collection(db, "pompiers"), where("role", "in", ["surveillant", "admin"])));
  const l = s.docs.map((d) => ({ ...d.data(), uid: d.id })).filter((m) => m.uid !== moi.uid && m.actif !== false && m.nom);
  if (!l.length) return `<li class="vide">Aucun autre surveillant. Le super admin peut en nommer un dans « Gérer les comptes ».</li>`;
  return l
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
    .map((m) => `<li><div class="membre-tete"><b>${escapeHtml(m.nom)}</b><button type="button" class="membre-btn" data-uid="${m.uid}" data-nom="${escapeHtml(m.nom).replace(/"/g, "&quot;")}">Choisir</button></div>
      <span>${m.role === "admin" ? "Super admin" : "Surveillant"}</span></li>`)
    .join("");
}

async function listeHistorique() {
  const s = await getDocs(query(collection(db, "gardes"), orderBy("heure", "desc"), limit(50)));
  return (
    s.docs
      .map((d) => {
        const x = d.data();
        const [qui, de, par] = [x.nom, x.de, x.par].map(escapeHtml);
        const texte =
          x.type === "fin" ? `<b>Fin de la garde de ${de}</b>${x.par && x.par !== x.de ? `, par ${par}` : ""}` : `<b>${qui}</b> ${x.de ? `prend la garde après ${de}` : "prend la garde"}`;
        return `<li>${texte}<span>${x.heure.toDate().toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}</span></li>`;
      })
      .join("") || `<li class="vide">Aucune garde enregistrée.</li>`
  );
}

async function proposer(e) {
  const b = e.target.closest("[data-uid]");
  if (!b) return;
  if (await envoyer(b, () => updateDoc(ACTUELLE, { vers: b.dataset.uid, versNom: b.dataset.nom }))) {
    depliee = false;
    afficherGarde();
    $("garde-dialogue").close();
    showToast(`Demande envoyée à ${b.dataset.nom}.`);
  } else $("garde-dialogue").close();
}
