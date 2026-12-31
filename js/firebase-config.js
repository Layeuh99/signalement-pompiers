// Configuration Firebase
//
// 1. Crée un projet gratuit sur https://console.firebase.google.com
// 2. Ajoute une application "Web" et copie la configuration ci-dessous
// 3. Active "Firestore Database" (mode test pour démarrer) dans la console Firebase
//
// Ce projet n'utilise aucun outil de build : Firebase est chargé directement
// depuis le CDN officiel via des imports ES Modules, supportés nativement
// par tous les navigateurs modernes (et donc compatibles XAMPP / Apache).

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app-check.js";
import { initializeFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// ⚠️ Remplace ces valeurs par celles de TON projet Firebase
// (Console Firebase > Paramètres du projet > Tes applications > Config SDK)
const firebaseConfig = {
  apiKey: "AIzaSyDbMHBXyu_DuGrb785PB-pDF18K29ZVaog",
  authDomain: "alerte-secours-pompiers-f4345.firebaseapp.com",
  projectId: "alerte-secours-pompiers-f4345",
  storageBucket: "alerte-secours-pompiers-f4345.firebasestorage.app",
  messagingSenderId: "377348244581",
  appId: "1:377348244581:web:4ff8202bc417dcfe2b728c",
};

export const app = initializeApp(firebaseConfig);

// Vérification invisible (App Check). Le navigateur prouve à Google qu'il ouvre
// bien ce site, sans question ni image à cocher. Cette clé est publique et ne
// marche que sur le domaine choisi à sa création. Vide : vérification coupée.
// Elle démarre dès l'accueil, pour être prête avant que le témoin envoie.
export const CLE_APP_CHECK = "6LfhvVUuAAAAAJjr4eKaJ5paso3QSCrX832lVhkM";
// Si Google ne répond pas, on n'attend pas plus de 4 secondes : le signalement
// part sans preuve. Un témoin ne doit pas être retardé par cette vérification.
class VerificationRapide extends ReCaptchaEnterpriseProvider {
  getToken() {
    return Promise.race([super.getToken(), new Promise((_, non) => setTimeout(() => non(new Error("Vérification trop lente")), 4000))]);
  }
}
if (CLE_APP_CHECK) {
  // Sur le PC de développement, la console affiche un jeton à déclarer dans Firebase.
  if (["localhost", "127.0.0.1"].includes(location.hostname)) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  initializeAppCheck(app, { provider: new VerificationRapide(CLE_APP_CHECK), isTokenAutoRefreshEnabled: true });
}

// useFetchStreams: false → force Firestore à utiliser du long-polling XHR
// classique plutôt que le streaming fetch. Sans ça, la connexion temps réel
// d'onSnapshot reste ouverte indéfiniment et certains navigateurs affichent
// l'onglet comme "en cours de chargement" en permanence.
export const db = initializeFirestore(app, { useFetchStreams: false });
