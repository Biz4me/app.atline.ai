import { readFileSync } from 'fs'
import { createHash } from 'crypto'

/**
 * LA VOIX DU PROSPECT QU'ARIA JOUE — une par contact, la même à chaque appel.
 *
 * 🔴 PERSISTANCE. Un prospect n'a pas une voix au hasard à chaque simulation :
 * il a LA SIENNE. On sème le tirage sur l'identité du contact (`contactId`),
 * jamais sur la session (qui change à chaque appel). Même contact → même voix,
 * à vie. C'est ce que vit un vrai distributeur : son prospect a une voix, point.
 *
 * 🔴 VARIÉTÉ. On tire dans les 25 voix « saved » choisies à l'oreille (13
 * féminines, 12 masculines), pas dans les deux voix uniques du coach. Chaque
 * prospect sonne différemment — le but affiché : « je veux du choix ».
 *
 * 🔴 GENRE INCONNU → POOL FÉMININ. Décision, pas repli technique : dix contacts
 * sur douze n'ont aucune civilité renseignée, « inconnu » est donc le cas
 * GÉNÉRAL. Il mérite une voix choisie (et variée), pas le hasard de la config.
 * La civilité se demande désormais à l'ajout d'un contact.
 *
 * Le catalogue des 25 vit dans un fichier de données du serveur (hors dépôt,
 * même logique que agent-config.json), partagé avec l'agent vocal qui reçoit
 * l'`id` Cartesia tel quel via la metadata participant.
 */

const DATA = '/opt/atline/data'
const AGENT_CONFIG = `${DATA}/agent-config.json`
const POOLS: Record<string, string> = {
  cartesia: `${DATA}/voix-prospects-cartesia.json`,
  elevenlabs: `${DATA}/voix-prospects-elevenlabs.json`,
  gradium: `${DATA}/voix-prospects-gradium.json`,
}

/**
 * Le TTS actif, lu dans la config de l'agent — SOURCE UNIQUE. L'agent lit le
 * même `tts_provider` pour parler : poser ici la voix du MÊME fournisseur rend
 * la cohérence provider↔voix automatique (jamais une voix ElevenLabs servie à
 * Cartesia, ni l'inverse). Config illisible ou valeur inconnue → cartesia, le sortant.
 */
function providerActif(): 'cartesia' | 'elevenlabs' | 'gradium' {
  try {
    const c = JSON.parse(readFileSync(AGENT_CONFIG, 'utf-8')) as { tts_provider?: string }
    if (c.tts_provider === 'elevenlabs') return 'elevenlabs'
    if (c.tts_provider === 'gradium') return 'gradium'
    return 'cartesia'
  } catch {
    return 'cartesia'
  }
}

export type Genre = 'homme' | 'femme'

/** Le champ `gender` est du texte libre en base, et déjà abîmé (« FEMME », « F »). */
export function genreDe(brut?: string | null): Genre | null {
  const c = (brut ?? '').trim().toUpperCase()[0]
  if (c === 'M' || c === 'H') return 'homme'
  if (c === 'F') return 'femme'
  return null
}

type VoixSaved = { id: string; name?: string; gender?: string }

function catalogue(): VoixSaved[] {
  const fichier = POOLS[providerActif()]
  try {
    const d = JSON.parse(readFileSync(fichier, 'utf-8')) as { saved?: VoixSaved[] }
    return Array.isArray(d.saved) ? d.saved.filter((v) => v.id && v.gender) : []
  } catch {
    // Pas de catalogue lisible (hors serveur, par exemple) : l'agent prendra sa
    // voix par défaut plutôt que de refuser la session.
    return []
  }
}

/**
 * L'`id` Cartesia de la voix du prospect, ou null (→ voix par défaut de l'agent).
 *  - `genre` donne le vivier (homme→masculine, femme→feminine ; inconnu→feminine).
 *  - `seed` fixe le tirage de façon DÉTERMINISTE : passer le `contactId` d'un
 *    vrai contact donne la persistance (même voix à chaque appel) ; passer l'id
 *    de session pour un drill abstrait donne de la variété, sans mémoire.
 * On trie le vivier par `id` avant d'indexer : le tirage ne dépend alors que de
 * l'ENSEMBLE des voix et du seed, pas de l'ordre du fichier (robuste à un
 * ré-export du catalogue).
 */
export function voixDuProspect(opts: { genre: Genre | null; seed: string }): string | null {
  const vise = (opts.genre ?? 'femme') === 'homme' ? 'masculine' : 'feminine'
  const pool = catalogue()
    .filter((v) => v.gender === vise)
    .sort((a, b) => a.id.localeCompare(b.id))
  if (!pool.length) return null
  const h = createHash('md5').update(opts.seed || 'defaut').digest()
  const idx = h.readUInt32BE(0) % pool.length
  return pool[idx].id
}
