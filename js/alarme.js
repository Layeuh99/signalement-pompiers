// Alarme : elle sonne sans arrêt, sur chaque appareil où les alertes sont
// activées, jusqu'à ce que le surveillant de garde ou le super admin appuie sur
// « J'ai vu l'alerte ». Changer le statut ne l'arrête pas si l'on n'a pas ce droit.
import { TYPES, dangerDe, rangDanger } from "./constants.js";
import { iconeType, TRIANGLE } from "./icones.js";
import { heure } from "./groupes.js";
import { escapeHtml, timeAgo } from "./utils.js";

// Les signalements plus anciens que cette fonction ne sonnent pas.
const DEPUIS = Date.parse("2026-12-23T12:45:00Z");

let zone, options;
let contexte = null; // son autorisé par un appui de l'utilisateur
let source = null; // son en cours
let cadence = ""; // "forte" ou "simple"
let verrou = null; // garde l'écran allumé
let attente = []; // alertes que personne d'autorisé n'a vues
let affichage = "";
const coupees = new Set(); // coupées sur cet appareil seulement

// options : ouvrir(id), marquer(liste), peutArreter(), activer()
export function initAlarme(o) {
  options = o;
  zone = document.getElementById("alarme");
  zone.addEventListener("click", surClic);
  const entete = document.querySelector(".topbar");
  const mesurer = () => document.documentElement.style.setProperty("--entete", `${entete?.offsetHeight || 0}px`);
  if (entete) new ResizeObserver(mesurer).observe(entete);
  document.addEventListener("visibilitychange", () => {
    if (!contexte || document.visibilityState !== "visible") return;
    if (contexte.state !== "running") contexte.resume().catch(() => {});
    garderEcran();
  });
  setInterval(() => {
    zone.querySelectorAll("[data-heure]").forEach((e) => (e.textContent = timeAgo(Number(e.dataset.heure))));
  }, 15000);
  setInterval(() => source && navigator.vibrate?.(cadence === "forte" ? [500, 200, 500, 200] : [400]), 2000);
}

export const sonActif = () => !!contexte;

// À appeler pendant un appui : les navigateurs refusent le son autrement.
export async function activerSon() {
  if (contexte) return;
  // Sur iPhone, le son passe même si le bouton silencieux est activé.
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  contexte = new (window.AudioContext || window.webkitAudioContext)();
  garderEcran();
  await contexte.resume();
  sonner();
  if (!source) essai();
  afficher();
}

export async function couperSon() {
  taire();
  const c = contexte;
  contexte = null;
  verrou?.release().catch(() => {});
  verrou = null;
  afficher();
  await c?.close();
}

// Reçoit tous les signalements, corbeille comprise : les écarter ne suffit pas à
// faire taire l'alarme.
export function majAlarme(recus) {
  attente = recus.filter((r) => !r.vuLe && heure(r) >= DEPUIS).sort((a, b) => rangDanger(a) - rangDanger(b) || heure(a) - heure(b));
  const ids = new Set(attente.map((r) => r.id));
  coupees.forEach((id) => ids.has(id) || coupees.delete(id));
  sonner();
  afficher();
}

async function garderEcran() {
  try {
    verrou = await navigator.wakeLock?.request("screen");
    if (!contexte) verrou?.release();
  } catch {
    // Batterie faible ou navigateur ancien : l'écran suit ses réglages.
  }
}

// ---------- Son ----------
function sonner() {
  const audibles = contexte ? attente.filter((r) => !coupees.has(r.id)) : [];
  if (!audibles.length) return taire();
  const voulue = audibles.some((r) => dangerDe(r).id === "oui") ? "forte" : "simple";
  if (source && cadence === voulue) return;
  taire();
  cadence = voulue;
  source = contexte.createBufferSource();
  source.buffer = motif(voulue);
  // Un son en boucle continue en arrière-plan, contrairement à une minuterie.
  source.loop = true;
  source.connect(contexte.destination);
  source.start();
}

function taire() {
  if (!source) return;
  source.stop();
  source = null;
  navigator.vibrate?.(0);
}

function motif(type) {
  const taux = contexte.sampleRate;
  // [fréquence, début, durée] en secondes
  const [duree, notes] = type === "forte" ? [1, [[960, 0, 0.5], [770, 0.5, 0.5]]] : [3, [[880, 0, 0.25], [880, 0.4, 0.25]]];
  const b = contexte.createBuffer(1, Math.round(duree * taux), taux);
  const d = b.getChannelData(0);
  notes.forEach(([f, debut, long]) => {
    const n = Math.round(long * taux);
    for (let i = 0; i < n; i++) {
      const bord = Math.min(1, i / 200, (n - i) / 200); // évite les claquements
      const x = (2 * Math.PI * f * i) / taux;
      d[Math.round(debut * taux) + i] += bord * (0.45 * Math.sin(x) + 0.15 * Math.sin(3 * x));
    }
  });
  return b;
}

// Bref signal pour confirmer que le son marche.
function essai() {
  const s = contexte.createBufferSource();
  s.buffer = motif("simple");
  s.connect(contexte.destination);
  s.start();
}

// ---------- Bandeau ----------
export function afficher() {
  if (!zone) return;
  const droit = options.peutArreter();
  const muettes = attente.length > 0 && attente.every((r) => coupees.has(r.id));
  const cle = JSON.stringify([attente.map((r) => [r.id, r.repere, r.corbeille, r.type, r.danger]), droit, !!contexte, muettes]);
  if (cle === affichage) return;
  affichage = cle;
  zone.classList.toggle("hidden", !attente.length);
  zone.classList.toggle("grave", attente.some((r) => dangerDe(r).id === "oui"));
  if (!attente.length) return void (zone.innerHTML = "");
  const n = attente.length;
  zone.innerHTML = `
    <div class="alarme-tete" role="alert"><i data-lucide="bell-ring"></i><b>${n > 1 ? `${n} alertes non vues` : "Alerte non vue"}</b></div>
    <ul>${attente
      .map((r) => {
        const type = TYPES.find((t) => t.id === r.type)?.label || "Urgence";
        return `<li><button type="button" class="alarme-voir" data-voir="${r.id}" ${r.corbeille ? "disabled" : ""}>
          <b>${iconeType(r.type)}${escapeHtml(type)}</b>
          <span>${dangerDe(r).id === "oui" ? TRIANGLE : ""}${[dangerDe(r).fiche, r.repere, r.corbeille && "mise à la corbeille"].filter(Boolean).map(escapeHtml).join(", ")}</span>
          <small data-heure="${heure(r)}">${timeAgo(heure(r))}</small></button>
          ${droit ? `<button type="button" class="alarme-vu" data-vu="${r.id}">J'ai vu l'alerte</button>` : ""}</li>`;
      })
      .join("")}</ul>
    <div class="alarme-pied">
      ${droit ? "" : `<p>Le surveillant de garde ou le super admin arrête l'alarme.</p>`}
      ${droit && n > 1 ? `<button type="button" data-tout>Tout marquer comme vu</button>` : ""}
      ${
        !contexte
          ? `<button type="button" data-son>Activer le son</button>`
          : muettes
            ? `<p>Son coupé sur cet appareil.</p>`
            : `<button type="button" data-muet>Couper le son ici</button>`
      }
    </div>`;
}

async function surClic(e) {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.voir) return options.ouvrir(b.dataset.voir);
  if ("son" in b.dataset) return options.activer();
  if ("muet" in b.dataset) {
    attente.forEach((r) => coupees.add(r.id));
    sonner();
    return afficher();
  }
  const liste = "tout" in b.dataset ? attente : attente.filter((r) => r.id === b.dataset.vu);
  b.disabled = true;
  await options.marquer(liste);
  b.disabled = false;
}
