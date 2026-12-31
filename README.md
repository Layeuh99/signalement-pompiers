# Alerte Secours — version HTML / CSS / JavaScript

Version 100% statique, sans build, sans npm — fonctionne directement avec **XAMPP** (ou n'importe quel serveur Apache/PHP), ou même en ouvrant `index.html` directement.

Deux vues :
- **Témoin** : signale un accident (type, gravité, description, photo, position GPS automatique).
- **Poste de commandement** : reçoit les signalements en temps réel, avec carte et suivi de statut.

---

## 1. Placer le projet dans XAMPP

Copie tout le dossier `signalement-pompiers-html/` dans :

```
C:\xampp\htdocs\signalement-pompiers\        (Windows)
/Applications/XAMPP/htdocs/signalement-pompiers/   (Mac)
```

Démarre Apache depuis le panneau de contrôle XAMPP, puis ouvre :

```
http://localhost/signalement-pompiers/
```

**Ne double-clique pas directement sur `index.html`** dans l'explorateur de fichiers : certains navigateurs bloquent les imports de modules JavaScript (`type="module"`) et la géolocalisation sur le protocole `file://`. Passe toujours par `http://localhost/...`.

---

## 2. Créer le projet Firebase (gratuit, 5 minutes)

1. Va sur https://console.firebase.google.com et clique **Ajouter un projet**.
2. Donne-lui un nom (ex. `alerte-secours-pompiers`).
3. Menu de gauche : **Compilation > Firestore Database** → **Créer une base de données** → mode **test** pour démarrer vite (voir `firestore.rules` pour sécuriser plus tard).
4. **Paramètres du projet** (icône engrenage) > **Vos applications** > icône Web (`</>`) pour enregistrer une app.
5. Copie les valeurs affichées (`apiKey`, `authDomain`, `projectId`, etc.).

---

## 3. Configurer Firebase dans le code

Ouvre `js/firebase-config.js` et remplace les valeurs `"REMPLACE_MOI"` par celles de ton projet :

```js
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "alerte-secours-pompiers.firebaseapp.com",
  projectId: "alerte-secours-pompiers",
  storageBucket: "alerte-secours-pompiers.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef",
};
```

Il n'y a pas de fichier `.env` ici (pas de build) : les clés Firebase Web sont conçues pour être visibles côté client, ce n'est pas un problème de sécurité — la vraie protection se fait via les règles Firestore (`firestore.rules`).

---

## 4. Tester

Recharge `http://localhost/signalement-pompiers/` dans le navigateur. Autorise la géolocalisation quand le navigateur la demande.

Pour tester depuis un téléphone sur le même réseau Wi-Fi : trouve l'adresse IP locale de ton PC (`ipconfig` sous Windows) et ouvre `http://<ton-ip>/signalement-pompiers/` depuis le téléphone. Note : la géolocalisation du navigateur exige HTTPS sur la plupart des mobiles récents — en local via IP en HTTP, certains navigateurs mobiles peuvent la bloquer. Pour un test terrain fiable, prévois un déploiement HTTPS (Firebase Hosting, Netlify, etc.).

---

## 5. Déployer les règles Firestore

Nécessite le CLI Firebase (`npm install -g firebase-tools`, une seule fois) :

```bash
firebase login
firebase init firestore
firebase deploy --only firestore:rules
```

---

## 6. Déployer en ligne (HTTPS, accessible sur mobile)

Le dossier est déjà 100% statique : héberge-le tel quel sur **Firebase Hosting**, Netlify, ou tout hébergement statique.

```bash
firebase init hosting     # dossier public = "." (racine du projet)
firebase deploy --only hosting
```

---

## Espace pompiers et apparence

Le menu (en bas sur téléphone, à gauche sur ordinateur) mène à quatre pages : **Alertes**, **Carte**, **Bilan** et **Moi**. Une alerte tient sur une ligne ; ouverte, elle propose l'étape suivante, l'appel, le trajet et la fiche. Les actions rares sont sous « Plus ».

Le mode clair ou sombre se choisit dès l'accueil, puis avec le bouton en haut à droite. Sans choix, l'application suit le réglage du téléphone. Les couleurs sont des variables au début de `css/style.css`.

---

## Garde et alarme

- **Pompier** : reçoit et traite les alertes. Il peut couper le son sur son appareil, pas arrêter l'alarme des autres.
- **Surveillant** : prend la garde. Pendant sa garde, il arrête l'alarme pour tout le monde avec « J'ai vu l'alerte ».
- **Super admin** : nomme les surveillants dans « Gérer les comptes », arrête l'alarme et peut reprendre la garde à tout moment.

L'alarme sonne en boucle sur chaque appareil où « Activer les alertes » a été touché, tant que l'application est ouverte. Un téléphone verrouillé peut couper le son : le poste de garde doit être un ordinateur ou une tablette branchés, écran allumé.

Collections Firestore : `garde/actuelle` (qui est de garde), `gardes` (historique, non modifiable). Le signalement garde `vuPar`, `vuNom` et `vuLe`.

---

## Structure du projet

```
index.html            → structure des deux vues (témoin / pompiers)
css/style.css         → tous les styles
js/
  firebase-config.js  → connexion Firebase (à remplir avec tes clés)
  reports.js          → création / écoute / mise à jour des signalements
  constants.js        → types d'urgence, gravités, statuts
  casernes.js         → casernes de sapeurs-pompiers (BNSP Sénégal) + calcul de la plus proche
  utils.js            → redimensionnement photo, formatage de date, notifications toast
  reportCard.js        → rendu HTML d'un signalement (partagé liste + carte)
  citoyen.js          → logique du formulaire de signalement
  pompier.js          → logique du tableau de bord temps réel (liste + bascule carte)
  map.js              → carte Leaflet : marqueurs, casernes, itinéraires, recadrage automatique
  app.js              → point d'entrée, bascule entre les deux vues
firestore.rules       → règles de sécurité Firestore
```

La vue « Poste de commandement » propose une carte (Leaflet + fond OpenStreetMap,
chargés via CDN, aucune clé requise) en plus de la liste : bouton **Liste / Carte**,
marqueurs colorés par gravité avec l'icône du type d'urgence, popup avec le détail
du signalement et les boutons de changement de statut, recadrage automatique sur
les signalements filtrés.

**Casernes et itinéraires (Sénégal)** : `js/casernes.js` contient 47 casernes de
sapeurs-pompiers (BNSP). 29 positions viennent d'OpenStreetMap (données ouvertes
ODbL). Les 18 autres casernes sont attestées par la liste officielle ou par la
presse, mais leur position exacte est inconnue : le point est au centre de la
ville et l'application affiche « position approximative ». Les sources et les
remarques sont dans `donnees/casernes_senegal.csv` et `.geojson`, avec deux
colonnes vides (`verifie_terrain`, `date_verification`) pour la collecte.
Chaque signalement affiche automatiquement la caserne la plus proche et
un bouton « Voir l'itinéraire sur la carte » (calcul interne, plus de lien
sortant vers Google Maps). Sur la carte, ouvrir le popup d'un signalement trace
l'itinéraire routier réel entre la caserne et le lieu du signalement.

`js/routing.js` calcule cet itinéraire via la **TomTom Routing API**
(`traffic=true`) quand une clé est présente dans `js/tomtom-config.js`. Cette clé
est visible par tous : elle doit être limitée au domaine `layeuh99.github.io` et au
produit Routing API sur https://developer.tomtom.com. Sans clé, ou en cas de panne,
l'application utilise [OSRM](http://project-osrm.org/), sans le trafic.

Sur la carte, tracer un itinéraire affiche aussi une **feuille de route**
(panneau en bas à droite, façon Network Analyst d'ArcGIS Pro) : liste des
instructions de conduite étape par étape, en français (TomTom fournit le texte
directement ; en repli OSRM, le texte est généré à partir du type de manœuvre).
Cliquer sur une étape centre la carte sur ce point.

---

## Prochaines étapes suggérées

- **Notifications** : Firebase Cloud Messaging pour alerter même app/onglet fermé.
- **Export vers ArcGIS Online / QGIS** : export périodique des signalements Firestore en GeoJSON.


---

## Ajouter ou retirer un pompier

Dans l'Espace pompiers, un administrateur ouvre **Gérer les comptes**, saisit le nom et
l'adresse mail, puis envoie. L'application crée le compte avec un mot de passe
aléatoire que personne ne voit, l'inscrit dans la collection `pompiers`, et
Firebase envoie un mail avec un lien pour choisir son mot de passe. Le lien est
valable une heure ; ensuite, « Renvoyer le mail » ou « Mot de passe oublié ? ».

- Un pompier a tous les droits sur les signalements (statuts, fiche, regroupement,
  suppression, statistiques, export), sauf la gestion des comptes.
- Un navigateur ne garde qu'une session à la fois. Le lien du mail ferme la session
  ouverte et demande de se connecter.
- **Désactiver** bloque le compte aussitôt. On peut le réactiver.
- **Supprimer** bloque le compte et le retire de la liste (`supprime: true`). Un
  site sans serveur ne peut pas effacer le compte Firebase d'une autre personne :
  pour l'effacer totalement, passer par **Authentication > Users**. Ajouter de
  nouveau la même adresse reprend le compte.
- Un administrateur ne peut pas être modifié depuis l'application.
- **Mon compte** permet à chacun de changer son mot de passe.
- Champs d'une fiche : `nom`, `email`, `role` (`pompier` ou `admin`), `actif`,
  `supprime`, `creeLe`, `creePar`, `derniereConnexion`.
- Le rôle `admin` ne se donne que dans la console Firebase, en modifiant la fiche.
- Les mails partent en français avec le texte par défaut de Firebase, qui refuse
  pour l'instant sa modification sur ce projet. Le bouton « Prévenir par WhatsApp »
  prépare un message d'explication.
- Le domaine du site doit figurer dans **Authentication > Paramètres > Domaines
  autorisés**.

Publier `firestore.rules` avant de mettre le site à jour : le site et les règles
doivent être de la même version.

`MODE_DEMO`, dans `js/constants.js`, affiche au témoin que les signalements ne sont
pas transmis à une caserne. Ne le passer à `false` que si une équipe surveille
réellement le poste de commandement.

## Fonctions du poste de commandement

- **Suivi par le témoin** : la collection `suivi` contient seulement le statut et
  l'heure. Le témoin la lit avec l'identifiant de son signalement.
- **Regroupement** : l'application signale deux alertes du même type reçues à moins
  de 300 m et de 60 minutes d'écart (`js/groupes.js`). Le pompier décide.
- **Alertes** : son et notifications tant que l'application est ouverte, même en
  arrière-plan. Application fermée, il faut un serveur d'envoi (non inclus).
- **Statistiques et export** : le GeoJSON (EPSG:4326) s'ouvre dans QGIS. L'export ne
  contient ni nom, ni téléphone, ni description, ni photo.
- **Corbeille** : « Mettre à la corbeille » cache un signalement sans l'effacer
  (`corbeille`, `corbeillePar`, `corbeilleLe`). Tout pompier peut le restaurer.
  Seul l'administrateur efface pour de bon, depuis la corbeille.
- **Photos** : rangées dans la collection `photos`, lues seulement à la demande.
- **Ordre d'affichage** : alertes ouvertes d'abord, puis par gravité (personnes en
  danger, non précisé, personne en danger), voir `parGravite` dans `js/groupes.js`.
- **Tableau de bord** : quatre sections (Ensemble, Carte, Casernes, Rapport) dans
  `js/stats.js`. Toutes les animations s'arrêtent si l'appareil demande moins de
  mouvement.
- **Session** : fermée après 15 minutes sans activité (`js/session.js`), sauf si les
  alertes sonores sont activées (pompier de garde).
- **Période chargée** : 30 jours au départ, puis 90 jours ou tout, à la demande.
  Les alertes encore ouvertes sont toujours chargées, même plus anciennes.

Après toute modification de la liste des fichiers, mettre à jour `sw.js`.

## Formulaire et suivi des interventions

Repris de la version ArcGIS Online (Survey123 et Experience Builder) :

- huit types d'urgence, question sur les personnes en danger, repère, téléphone
  obligatoire ;
- statuts Nouveau, Affecté, En route, Sur place, Clôturé et Fausse alerte. L'heure
  du premier passage à chaque statut est enregistrée par le serveur ;
- formulaire de signalement repris du formulaire Survey123 (mêmes questions, même
  ordre, même style). La vidéo n'y est pas : elle demande Firebase Storage ;
- tableau de bord animé (`js/stats.js`) : chiffres clés, événements dans le temps et
  par heure, étapes en cours, et carte qui rejoue les événements dans l'ordre. Les
  animations se coupent si l'appareil demande moins de mouvement ;
- fiche d'intervention avec la caserne affectée et les observations. Affecter une
  caserne à un nouveau signalement le fait passer à « Affecté » ;
- « Y aller avec Google Maps », depuis la position du pompier.

Les listes sont dans `js/constants.js`. Un nouveau type ou statut doit aussi être
ajouté à `firestore.rules`. Liens directs : `#signaler` et `#pompiers`.

## Icônes

Types d'urgence : [Font Awesome Free 7](https://fontawesome.com) (CC BY 4.0) et [Material Design Icons](https://pictogrammers.com) (Apache 2.0). Autres icônes : [Lucide](https://lucide.dev) (ISC). Les dessins sont dans `js/icones.js`. Le triangle rouge est réservé aux alertes avec des personnes en danger ; ce n'est pas un panneau officiel.


## Sécurité

- **Vérification invisible** (`js/firebase-config.js`, `CLE_APP_CHECK`) : Firebase App Check avec reCAPTCHA Enterprise. Clé créée le 31 décembre 2026 pour `layeuh99.github.io`, jeton valable un jour. Rien n'est bloqué pour l'instant : regarder d'abord les mesures dans la console, puis activer le blocage sur Firestore seulement.
- **Identifiant des signalements** : 20 lettres et chiffres, imposés par `firestore.rules`. L'application n'affiche pas un signalement dont l'identifiant contient autre chose.
- **Politique de sécurité (CSP)** dans `index.html` : tout nouveau service (carte, trajet) doit y être ajouté. Si le petit script du haut de page change, recalculer son empreinte sha256, affichée par la console du navigateur.
- **Texte venu d'un formulaire** : toujours passer par `escapeHtml` avant de l'écrire dans la page.

## Sauvegarde

« Moi », « Sauvegarder les données » (super admin) télécharge un fichier JSON : signalements, photos, équipe et gardes. Il contient des noms et des numéros : le garder hors ligne, jamais dans ce dépôt. Les mots de passe n'y sont pas. Pour le remettre dans une base : `outils/restaurer.mjs`, à lancer sur un PC, qui n'écrase jamais un document présent.
