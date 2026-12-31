import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  initializeAuth,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  deleteUser,
  sendPasswordResetEmail,
  reauthenticateWithCredential,
  updatePassword,
  EmailAuthProvider,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { app } from "./firebase-config.js";

// Même mémoire de connexion que getAuth, sans le module des fenêtres Google :
// il est inutile ici et la protection de la page (CSP) le bloquerait.
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
auth.languageCode = "fr"; // langue des mails envoyés par Firebase

export function login(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export function logout() {
  return signOut(auth);
}

// callback(user) est appelé immédiatement avec l'état courant, puis à chaque
// connexion/déconnexion. user vaut null si personne n'est connecté.
export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

// Envoie le lien qui permet de choisir un mot de passe. Il sert à l'invitation
// comme au mot de passe oublié, et n'est valable qu'une heure. Au retour sur le
// site, "?connexion" ferme la session déjà ouverte dans ce navigateur : sinon la
// personne se retrouverait dans le compte d'un autre.
export async function envoyerLienMotDePasse(email) {
  try {
    await sendPasswordResetEmail(auth, email, { url: `${location.origin}${location.pathname}?connexion#pompiers` });
  } catch (err) {
    // Domaine absent de la liste Firebase : le lien marche, sans retour au site.
    if (err?.code !== "auth/unauthorized-continue-uri") throw err;
    await sendPasswordResetEmail(auth, email);
  }
}

export async function changerMotDePasse(actuel, nouveau) {
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, actuel));
  await updatePassword(user, nouveau);
}

// Crée le compte d'un collègue sans déconnecter l'administrateur, grâce à une
// seconde connexion temporaire. Le mot de passe est aléatoire et n'est ni
// affiché ni conservé : le pompier choisit le sien avec le lien reçu par mail.
// Si inscrire(uid) échoue, le compte est supprimé pour pouvoir recommencer.
export async function creerCompte(email, inscrire) {
  const temporaire = initializeApp(app.options, `creation-${Date.now()}`);
  try {
    const authTemporaire = initializeAuth(temporaire, { persistence: inMemoryPersistence });
    const hasard = Array.from(crypto.getRandomValues(new Uint8Array(24)), (o) => o.toString(16).padStart(2, "0")).join("");
    const { user } = await createUserWithEmailAndPassword(authTemporaire, email, `Aa1!${hasard}`);
    try {
      await inscrire(user.uid);
    } catch (err) {
      await deleteUser(user).catch(() => {});
      throw err;
    }
  } finally {
    await deleteApp(temporaire);
  }
}
