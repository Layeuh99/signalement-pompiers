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
import { libererSi } from "./garde.js";
import { escapeHtml, showToast } from "./utils.js";

const $ = (id) => document.getElementById(id);
const fiche = (uid) => doc(db, "pompiers", uid);
let membres = [];
let arreter = null;
let filtre = "tous";

// Les messages flottants passent derrière une fenêtre ouverte : on écrit dedans.
const info = (texte) => ($("equipe-info").textContent = texte);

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
  $("equipe-btn").addEventListener("click", () => {
    $("equipe-form").reset();
    $("equipe-ajout").open = false;
    $("equipe-recherche").value = "";
    filtre = "tous";
    $("equipe-erreur").textContent = "";
    info("");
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
    $("equipe").showModal();
  });
  $("equipe-form").addEventListener("submit", inviter);
  $("equipe-recherche").addEventListener("input", afficherMembres);
  $("equipe-filtres").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    filtre = b.dataset.filtre;
    afficherMembres();
  });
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
  const role = $("equipe-role").value;
  if (membres.some((m) => m.email === email && !m.supprime)) {
    $("equipe-erreur").textContent = "Cette personne est déjà dans la liste.";
    return;
  }
  // Une faute de frappe donnerait l'accès à un inconnu : on fait relire.
  if (!confirm(`Donner accès à l'Espace pompiers à ${nom} ?\n\nVérifiez bien l'adresse : ${email}`)) return;
  const ajoute = await executer($("equipe-valider"), $("equipe-erreur"), async () => {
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
  if (!ajoute) return;
  $("equipe-form").reset();
  $("equipe-ajout").open = false;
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
  const { question, champs, fait } = {
    desactiver: {
      question: `Désactiver le compte de ${m.nom} ?\n\nIl perd l'accès tout de suite. Vous pourrez le réactiver.`,
      champs: { actif: false },
      fait: `Compte de ${m.nom} désactivé.`,
    },
    reactiver: { champs: { actif: true }, fait: `Compte de ${m.nom} réactivé.` },
    surveillant: { champs: { role: "surveillant" }, fait: `${m.nom} est maintenant surveillant.` },
    pompier: { champs: { role: "pompier" }, fait: `${m.nom} est maintenant pompier.` },
    supprimer: {
      question: `Supprimer le compte de ${m.nom} (${m.email || "sans adresse"}) ?\n\nIl perd l'accès et disparaît de la liste. Pour le reprendre, il faudra l'ajouter de nouveau.`,
      champs: { actif: false, supprime: true },
      fait: `Compte de ${m.nom} supprimé.`,
    },
  }[bouton.dataset.action];
  if (question && !confirm(question)) return;
  const reussi = await executer(bouton, $("equipe-erreur"), () => {
    const batch = writeBatch(db);
    batch.update(fiche(m.uid), champs);
    if (bouton.dataset.action !== "surveillant" && bouton.dataset.action !== "reactiver") libererSi(m.uid, batch);
    return batch.commit();
  });
  if (reussi) info(fait);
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

function afficherMembres() {
  const jour = (t) => t.toDate().toLocaleDateString("fr-FR");
  const simple = (t) => (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const presents = membres.filter((m) => !m.supprime);
  const cherche = simple($("equipe-recherche").value.trim());

  $("equipe-filtres").innerHTML = Object.entries({ tous: "Tous", ...ETATS })
    .map(([id, label]) => {
      const n = id === "tous" ? presents.length : presents.filter((m) => etatDe(m) === id).length;
      return `<button type="button" class="filter-btn ${id === filtre ? "active" : ""}" data-filtre="${id}" aria-pressed="${id === filtre}">${label} · ${n}</button>`;
    })
    .join("");

  const visibles = presents.filter((m) => (filtre === "tous" || etatDe(m) === filtre) && simple(`${m.nom} ${m.email}`).includes(cherche));
  const action = (m, id, texte, classe = "") =>
    `<button type="button" class="membre-btn ${classe}" data-action="${id}" data-uid="${m.uid}">${texte}</button>`;
  $("equipe-liste").innerHTML =
    visibles
      .map((m) => {
        const etat = etatDe(m);
        const dates = [
          m.creeLe && `Ajouté le ${jour(m.creeLe)}`,
          m.derniereConnexion ? `Dernière connexion le ${jour(m.derniereConnexion)}` : m.role !== "admin" && "Jamais connecté",
        ].filter(Boolean);
        const boutons =
          m.role === "admin"
            ? ""
            : [
                etat !== "desactive" && m.email && action(m, "mail", "Renvoyer le mail"),
                etat === "attente" &&
                  m.email &&
                  `<a class="membre-btn" target="_blank" rel="noopener noreferrer" href="${escapeHtml(lienWhatsApp(m))}">WhatsApp</a>`,
                etat !== "desactive" && (m.role === "surveillant" ? action(m, "pompier", "Remettre pompier") : action(m, "surveillant", "Nommer surveillant")),
                etat === "desactive" ? action(m, "reactiver", "Réactiver") : action(m, "desactiver", "Désactiver"),
                action(m, "supprimer", "Supprimer", "danger"),
              ]
                .filter(Boolean)
                .join("");
        return `<li>
        <div class="membre-tete"><b>${escapeHtml(m.nom || "Sans nom")}</b>
          <span class="etat ${m.role === "admin" ? "admin" : etat}">${m.role === "admin" ? "Super admin" : ETATS[etat]}</span></div>
        ${m.role === "surveillant" ? `<span class="membre-role">Surveillant</span>` : ""}
        <span>${escapeHtml(m.email || "Adresse mail inconnue")}</span>
        ${dates.length ? `<span>${dates.join(". ")}</span>` : ""}
        ${boutons ? `<div class="membre-actions">${boutons}</div>` : ""}
      </li>`;
      })
      .join("") || `<li class="vide">${membres.length ? "Aucun compte ne correspond." : "Chargement des comptes…"}</li>`;
}
