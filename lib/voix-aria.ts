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
 * 🔴 GENRE : CIVILITÉ, SINON PRÉNOM, SINON FÉMININ. La civilité renseignée fait
 * foi. Quand elle manque (le cas général : dix contacts sur douze n'en ont
 * aucune), on DÉDUIT le genre du prénom (Jean → homme, Marie → femme) — sinon
 * un contact nommé « Jean » se retrouvait avec une voix de femme. Prénom non
 * reconnu (ou mixte, indécidable) → pool féminin : une voix choisie et variée,
 * jamais le hasard de la config.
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

/**
 * Déduction du genre par le PRÉNOM — le repli quand la civilité manque. On NE
 * devine PAS par la terminaison (« -e » = féminin casse sur Pierre, Luca…) :
 * deux listes des prénoms FR les plus courants, et c'est tout. Un prénom absent
 * des deux, ou mixte (Camille, Dominique, Claude…), reste `null` : on ne tranche
 * pas à l'aveugle. Entrée normalisée (sans accent, minuscule, 1er segment d'un
 * composé « Jean-Pierre » → « jean »).
 */
const PRENOMS_HOMME = new Set([
  'jean', 'pierre', 'michel', 'andre', 'philippe', 'rene', 'louis', 'alain', 'jacques', 'bernard',
  'marcel', 'daniel', 'roger', 'robert', 'paul', 'henri', 'georges', 'joseph', 'raymond', 'christian',
  'gerard', 'marc', 'francois', 'patrick', 'nicolas', 'christophe', 'laurent', 'stephane', 'pascal', 'eric',
  'david', 'frederic', 'olivier', 'thierry', 'sebastien', 'julien', 'thomas', 'alexandre', 'maxime', 'antoine',
  'vincent', 'guillaume', 'benjamin', 'romain', 'florian', 'kevin', 'anthony', 'jonathan', 'mathieu', 'matthieu',
  'jerome', 'fabien', 'cedric', 'damien', 'gael', 'loic', 'yann', 'bruno', 'didier', 'serge',
  'gilbert', 'guy', 'yves', 'lucas', 'hugo', 'theo', 'nathan', 'enzo', 'mathis', 'gabriel',
  'raphael', 'arthur', 'jules', 'adam', 'noah', 'ethan', 'clement', 'quentin', 'baptiste', 'valentin',
  'alexis', 'dylan', 'bastien', 'corentin', 'tristan', 'martin', 'simon', 'aurelien', 'emmanuel', 'remi',
  'adrien', 'gregory', 'ludovic', 'sylvain', 'franck', 'herve', 'joel', 'patrice', 'denis', 'regis',
  'xavier', 'arnaud', 'bertrand', 'edouard', 'gaetan', 'gilles', 'jeremy', 'jeremie', 'lionel', 'victor',
  'william', 'samuel', 'stanislas', 'nolan', 'rayan', 'karim', 'mohamed', 'mehdi', 'nabil', 'rachid',
  'samir', 'youssef', 'amine', 'bilal', 'hamza', 'ali', 'omar', 'said', 'farid', 'sofiane',
  'ismael', 'ibrahim', 'adil', 'nordine', 'kamel', 'fabrice', 'richard', 'jean-pierre', 'teddy', 'wilfried',
])
const PRENOMS_FEMME = new Set([
  'marie', 'jeanne', 'francoise', 'monique', 'catherine', 'nathalie', 'isabelle', 'sylvie', 'anne', 'martine',
  'nicole', 'christine', 'veronique', 'sandrine', 'stephanie', 'valerie', 'celine', 'aurelie', 'julie', 'laure',
  'laetitia', 'emilie', 'elodie', 'audrey', 'amandine', 'marion', 'pauline', 'manon', 'lea', 'chloe',
  'sarah', 'laura', 'marine', 'oceane', 'mathilde', 'charlotte', 'justine', 'melanie', 'caroline', 'delphine',
  'virginie', 'florence', 'patricia', 'brigitte', 'chantal', 'michele', 'denise', 'simone', 'jacqueline', 'madeleine',
  'helene', 'claire', 'sophie', 'agnes', 'beatrice', 'dorothee', 'fanny', 'gaelle', 'ingrid', 'karine',
  'magali', 'muriel', 'myriam', 'severine', 'vanessa', 'emma', 'jade', 'louise', 'alice', 'ines',
  'lina', 'zoe', 'juliette', 'louna', 'romane', 'lilou', 'eva', 'anna', 'clara', 'lucie',
  'nina', 'margaux', 'eleonore', 'apolline', 'capucine', 'victoire', 'agathe', 'albane', 'ambre', 'axelle',
  'berenice', 'carla', 'celia', 'coralie', 'elsa', 'estelle', 'flavie', 'garance', 'iris', 'joanna',
  'josephine', 'lana', 'lola', 'maelys', 'maeva', 'melissa', 'morgane', 'noemie', 'oriane', 'perrine',
  'roxane', 'salome', 'solene', 'tiphaine', 'yasmine', 'nawel', 'nadia', 'fatima', 'farida', 'samira',
  'leila', 'amel', 'sabrina', 'soraya', 'kenza', 'imane', 'meryem', 'aicha', 'rachida', 'naima',
  'elisabeth', 'colette', 'ghislaine', 'genevieve', 'odile', 'corinne', 'sabine', 'aurore', 'clemence', 'margot',
])

function normPrenom(s: string): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .split(/[\s-]/)[0]
}

export function genreDuPrenom(prenom?: string | null): Genre | null {
  const p = normPrenom(prenom ?? '')
  if (!p) return null
  if (PRENOMS_HOMME.has(p)) return 'homme'
  if (PRENOMS_FEMME.has(p)) return 'femme'
  return null
}

/**
 * LE genre d'un contact pour choisir sa voix, en UN seul endroit : civilité
 * renseignée d'abord (fait foi), sinon déduction par le prénom. C'est CETTE
 * fonction que doivent appeler les routes token — jamais `genreDe(gender)` seul,
 * qui retombe dans le piège « inconnu → voix de femme » pour un homme sans
 * civilité. Renvoie `null` si rien n'est décidable (→ pool féminin dans voixDuProspect).
 */
export function genreContact(opts: { gender?: string | null; prenom?: string | null }): Genre | null {
  return genreDe(opts.gender) ?? genreDuPrenom(opts.prenom)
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
