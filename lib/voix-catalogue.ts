import { readFileSync, statSync } from "fs"

/**
 * LE CATALOGUE DES VOIX DU COACH — les 25 voix choisies à l'oreille (13
 * féminines, 12 masculines), partagé EN LECTURE avec Aria (même fichier de
 * données hors dépôt). Aria y tire une voix par prospect ; ICI on les expose
 * pour que le distributeur CHOISISSE la voix de son coach — un réglage, comme
 * l'accent ou le thème clair/sombre.
 *
 * 🔴 ON NE TOUCHE PAS AU CHEMIN D'ARIA. On lit le même fichier, c'est tout : la
 * mécanique « une voix par prospect » (`voix-aria.ts`) reste intacte.
 */

const CATALOGUE = "/opt/atline/data/voix-prospects-cartesia.json"
const SAMPLES = "/opt/atline/data/voix-samples"

// Cache-buster : l'URL d'échantillon est fixe (`?id=`) et servie `immutable`
// 24 h. Si on régénère un MP3 (même nom), l'app garderait l'ancien. On suffixe
// la date de modif du fichier : régénérer => `v=` change => URL neuve => fraîche,
// et `immutable` redevient correct (chaque version a son URL).
function versionEchantillon(id: string): number {
  try {
    return Math.floor(statSync(`${SAMPLES}/${id}.mp3`).mtimeMs)
  } catch {
    return 0
  }
}

export type VoixGenre = "homme" | "femme"

// Les deux voix historiques du coach : repli si le réglage est vide. Un compte
// qui n'a jamais rien choisi garde Dorian (homme) / Solène (femme), donc le
// comportement d'avant ce réglage ne change pas.
export const VOIX_DORIAN = "57c90262-e4a1-4496-b256-98e3a92d8d82"
export const VOIX_SOLENE = "c9f95851-235c-458c-acfb-67cdb2558538"

// La CARACTÉRISTIQUE en français : le `tagline` du catalogue est en anglais
// (métadonnée Cartesia). Par id ; à défaut on retombe sur le tagline brut.
const TRAITS_FR: Record<string, string> = {
  "6acedd3e-bac4-41bc-8c7c-ef560d27e778": "Facilitatrice claire", // Clémence
  "d6f67b55-1fec-4319-8949-32ec9fa863c9": "Relais d'information", // Elise
  "5f83e88f-9b5a-4563-95c4-904f4b0036e9": "Soutien rassurant", // Inaya
  "7c58f4a4-a72c-42fa-a503-41b9408820f3": "Communicante posée", // Inès
  "92579402-6868-412e-b845-3efed0be7a9e": "Présence stable", // Jade
  "045b0ec6-3bed-4bc8-b797-b90a7bb5b445": "Accueil attentif", // Lise
  "e70cceed-576e-4fc1-9fc1-f1e137f15367": "Voix d'ancrage", // Louise
  "80f117a5-5196-4b64-8b4c-efda3d3ab176": "Accueil attentionné", // Maëlle B
  "90358bc7-3328-4b93-a942-d0447d7d4b5c": "Relais efficace", // Sarah
  "c9f95851-235c-458c-acfb-67cdb2558538": "Alliée du client", // Solène
  "0d09e991-5763-406e-b637-02bc431ef72d": "Voix vibrante", // Valérie
  "b56a7171-86f0-42b6-b3fa-a316794aa4e0": "Guide informative", // Zoé
  "658607d6-26cd-4ab5-8a36-d964ee4b1051": "Liaison efficace", // Élise
  "5def377d-908b-4540-8bd7-3c968fcae351": "Modérateur méthodique", // Benoît
  "57c90262-e4a1-4496-b256-98e3a92d8d82": "Analyste bienveillant", // Dorian
  "d9f4af15-c402-4f50-bbda-d8823d028d6a": "Hôte dynamique", // Henri
  "8f1e9d27-96ff-405e-9213-7432a784ac0b": "Hôte raffiné", // Jules
  "7345dfa5-ee04-44d2-abf4-29262b880ab4": "Présence fiable", // Laurent
  "004e0148-b251-48ae-b77a-234fbb5e2099": "Questionneur méthodique", // Louis
  "93c98a2b-7d15-4f7b-8236-294b1e02b1c0": "Expert assuré", // Mathieu
  "996ec149-0dca-4389-ad08-e2d6f906b4bf": "Pédagogue analytique", // Mathis
  "cc7d2711-69af-4072-9674-df588dd85682": "Modérateur posé", // Maxime
  "78291f16-fc9b-4f72-a21b-1ac7d767d104": "Orienté solution", // Nolan
  "bfd5390b-e4f9-4e44-95ab-9ebd223acd62": "Professionnel posé", // Pierre
  "fbc431c6-7d79-4ef5-b1bb-aab9f579c690": "Guide clair", // Younes
}

type VoixSaved = { id: string; name?: string; gender?: string; tagline?: string }

export type VoixCoach = {
  id: string
  prenom: string
  genre: VoixGenre
  trait: string
  /** Chemin RELATIF de l'échantillon (le mobile préfixe `API_BASE`). */
  echantillon: string
}

function brut(): VoixSaved[] {
  try {
    const d = JSON.parse(readFileSync(CATALOGUE, "utf-8")) as { saved?: VoixSaved[] }
    return Array.isArray(d.saved) ? d.saved.filter((v) => v.id && v.gender) : []
  } catch {
    // Hors serveur (pas de catalogue lisible) : liste vide. L'écran affiche
    // alors « rien à proposer » plutôt que de casser, et le coach garde sa voix
    // par défaut.
    return []
  }
}

/** Les 25 voix prêtes pour l'écran : prénom, genre FR, caractéristique FR, URL d'échantillon. */
export function catalogueVoix(): VoixCoach[] {
  return brut().map((v) => ({
    id: v.id,
    // Prénom affiché : on retire un initial de désambiguïsation en fin de nom
    // (« Maëlle B » → « Maëlle ») — même règle que la génération des échantillons.
    prenom: (v.name?.trim() || "Voix").replace(/\s+[A-Z]$/, ""),
    genre: v.gender === "masculine" ? "homme" : "femme",
    trait: TRAITS_FR[v.id] ?? (v.tagline?.trim() || ""),
    echantillon: `/api/public/voix/echantillon?id=${v.id}&v=${versionEchantillon(v.id)}`,
  }))
}

/** Le genre d'une voix du catalogue (repli sur les deux voix historiques). */
export function genreDeVoix(id: string): VoixGenre | null {
  const v = brut().find((x) => x.id === id)
  if (v) return v.gender === "masculine" ? "homme" : "femme"
  if (id === VOIX_DORIAN) return "homme"
  if (id === VOIX_SOLENE) return "femme"
  return null
}

/** Une voix est-elle connue du catalogue (ou l'une des deux historiques) ? */
export function estVoixConnue(id: string): boolean {
  return id === VOIX_DORIAN || id === VOIX_SOLENE || brut().some((v) => v.id === id)
}

export type ReglageVoix = {
  coachGenre?: string | null
  coachVoixHomme?: string | null
  coachVoixFemme?: string | null
}

/** L'id Cartesia ACTIF du coach selon le réglage (genre → voix du genre), repli Dorian/Solène. */
export function voixActiveCoach(r: ReglageVoix): string {
  const femme = (r.coachGenre ?? "homme") === "femme"
  return femme ? r.coachVoixFemme || VOIX_SOLENE : r.coachVoixHomme || VOIX_DORIAN
}
