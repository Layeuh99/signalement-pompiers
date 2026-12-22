import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { auth, creerCompte, envoyerLienMotDePasse, changerMotDePasse } from "./auth.js";
import { escapeHtml, showToast } from "./utils.js";

const $ = (id) => document.getElementById(id);
const fiche = (uid) => doc(db, "pompiers", uid);
let membres = [];
let arreter = null;

// Les messages flottants passent derrière une fenêtre ouverte : on écrit dedans.
const info = (texte) => ($("equipe-info").textContent = texte);

export const estActif = (p) => !!p && p.actif !== false;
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
  $("equipe-btn").addEventListener("click", () => {
    $("equipe-form").reset();
    $("equipe-erreur").textContent = "";
    info("");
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
    $("equipe").showModal();
  });
  $("equipe-form").addEventListener("submit", inviter);
  $("equipe-liste").addEventListener("click", agir);
}

// À la déconnexion, ou quand le compte perd ses droits d'administrateur.
export function fermerEquipe() {
  arreter?.();
  arreter = null;
  membres = [];
  $("equipe-liste").replaceChildren();
  $("equipe").close();
}

async function inviter(e) {
  e.preventDefault();
  info("");
  const nom = $("equipe-nom").value.trim();
  const email = $("equipe-email").value.trim().toLowerCase();
  if (membres.some((m) => m.email === email)) {
    $("equipe-erreur").textContent = "Cette personne est déjà dans la liste.";
    return;
  }
  // Une faute de frappe donnerait l'accès à un inconnu : on fait relire.
  if (!confirm(`Donner accès à l'Espace pompiers à ${nom} ?\n\nVérifiez bien l'adresse : ${email}`)) return;
  const ajoute = await executer($("equipe-valider"), $("equipe-erreur"), () =>
    creerCompte(email, (uid) =>
      setDoc(fiche(uid), { nom, email, role: "pompier", actif: true, creeLe: serverTimestamp(), creePar: auth.currentUser.email })
    )
  );
  if (!ajoute) return;
  $("equipe-form").reset();
  if (await executer($("equipe-valider"), $("equipe-erreur"), () => envoyerLienMotDePasse(email))) {
    info(`Mail envoyé à ${email}. Il peut arriver dans les courriers indésirables : prévenez le pompier.`);
  } else {
    $("equipe-erreur").textContent += " Le compte est créé : utilisez « Renvoyer le mail ».";
  }
}

async function agir(e) {
  const bouton = e.target.closest("button[data-action]");
  const m = membres.find((x) => x.uid === bouton?.dataset.uid);
  if (!m) return;
  info("");
  if (bouton.dataset.action === "mail") {
    if (await executer(bouton, $("equipe-erreur"), () => envoyerLienMotDePasse(m.email))) info(`Mail envoyé à ${m.email}.`);
    return;
  }
  const actif = !estActif(m);
  if (!actif && !confirm(`Retirer l'accès de ${m.nom} ? Vous pourrez le réactiver.`)) return;
  if (await executer(bouton, $("equipe-erreur"), () => updateDoc(fiche(m.uid), { actif }))) info(actif ? "Accès réactivé." : "Accès retiré.");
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

function afficherMembres() {
  const jour = (t) => t.toDate().toLocaleDateString("fr-FR");
  $("equipe-liste").innerHTML = membres
    .map((m) => {
      const etat = !estActif(m)
        ? "Accès retiré"
        : m.derniereConnexion
          ? `Dernière connexion le ${jour(m.derniereConnexion)}`
          : m.creeLe
            ? `Invité le ${jour(m.creeLe)}, pas encore connecté`
            : "Accès actif";
      const moi = m.uid === auth.currentUser?.uid;
      return `<li class="${estActif(m) ? "" : "inactif"}">
        <div><b>${escapeHtml(m.nom || "Sans nom")}</b>${m.role === "admin" ? ' <span class="role-admin">Administrateur</span>' : ""}
          <span>${escapeHtml(m.email || "")}</span><span>${etat}</span></div>
        ${
          moi
            ? ""
            : `<div class="membre-actions">
          ${estActif(m) && m.email ? `<button type="button" class="link-btn" data-action="mail" data-uid="${m.uid}">Renvoyer le mail</button>` : ""}
          ${estActif(m) && m.email && !m.derniereConnexion ? `<a class="link-btn" target="_blank" rel="noopener noreferrer" href="${escapeHtml(lienWhatsApp(m))}">Prévenir par WhatsApp</a>` : ""}
          <button type="button" class="link-btn" data-action="acces" data-uid="${m.uid}">${estActif(m) ? "Retirer l'accès" : "Réactiver"}</button></div>`
        }
      </li>`;
    })
    .join("");
}
