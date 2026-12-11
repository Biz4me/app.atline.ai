/**
 * IMPORTER DES CONTACTS DEPUIS UN TABLEUR.
 *
 * ── POURQUOI UN COLLAGE ET PAS UN FICHIER ─────────────────────────────────
 *
 * 🧭 Un tableur copie en TSV. Sélectionner, copier, coller : trois gestes
 * qu'on connaît déjà. Un envoi de fichier aurait demandé un analyseur de
 * classeur, donc une dépendance, un stockage et un format de plus à tenir —
 * pour le même résultat.
 *
 * ── 🔴 LES QUATRE RÈGLES QUI PROTÈGENT LE CARNET ──────────────────────────
 *
 *   1. **UNE CELLULE VIDE N'EFFACE JAMAIS.** Vide veut dire « je n'ai pas
 *      renseigné », pas « efface ». Sans cette règle, réimporter un fichier
 *      où l'on n'a rempli que deux colonnes viderait les vingt-quatre autres,
 *      en silence.
 *   2. **ON LIT PAR LE NOM DE COLONNE, pas par sa position.** Une colonne
 *      déplacée ou retirée ne doit pas écrire un métier dans une ville.
 *   3. **UNE VALEUR INCONNUE REJETTE LA LIGNE, en disant laquelle et
 *      pourquoi.** La corriger en douce écrirait autre chose que ce qui est
 *      écrit dans le fichier.
 *   4. **ON REGARDE AVANT D'ÉCRIRE.** L'analyse ne touche rien ; l'écriture
 *      est un second geste. Vérification et destruction ne partagent pas la
 *      même commande.
 */

/* ── Les valeurs acceptées : ce qu'on écrit → ce que la base enregistre ── */
const CORRESPONDANCES: Record<string, Record<string, string>> = {
  gender: { monsieur: 'HOMME', madame: 'FEMME', homme: 'HOMME', femme: 'FEMME' },
  kind: { prospect: 'PROSPECT', client: 'CLIENT', partenaire: 'PARTENAIRE' },
  market: { chaud: 'CHAUD', tiède: 'TIEDE', tiede: 'TIEDE', froid: 'FROID' },
  personality: { rouge: 'ROUGE', vert: 'VERT', bleu: 'BLEU', jaune: 'JAUNE' },
  prospectStage: {
    nouveau: 'NOUVEAU',
    invitation: 'INVITATION',
    présentation: 'PRESENTATION',
    presentation: 'PRESENTATION',
    suivi: 'SUIVI',
    closing: 'CLOSING',
  },
  clientStage: {
    'nouveau client': 'C_NOUVEAU',
    'première commande': 'C_PREMIERE',
    'premiere commande': 'C_PREMIERE',
    régulier: 'C_REGULIER',
    regulier: 'C_REGULIER',
    ambassadeur: 'C_AMBASSADEUR',
  },
  partnerStage: {
    démarrage: 'DEMARRAGE',
    demarrage: 'DEMARRAGE',
    formation: 'FORMATION',
    actif: 'ACTIF',
    leader: 'LEADER',
  },
  source: {
    connaissance: 'CONNAISSANCE',
    famille: 'FAMILLE',
    référé: 'REFERE',
    refere: 'REFERE',
    événement: 'EVENEMENT',
    evenement: 'EVENEMENT',
    instagram: 'INSTAGRAM',
    facebook: 'FACEBOOK',
    linkedin: 'LINKEDIN',
    tiktok: 'TIKTOK',
    'page de capture': 'PAGE_CAPTURE',
    'campagne e-mail': 'CAMPAGNE_EMAIL',
    'rendez-vous entrant': 'RDV_INBOUND',
    'bot whatsapp': 'BOT_WHATSAPP',
    'bot telegram': 'BOT_TELEGRAM',
    import: 'IMPORT',
    'saisi à la main': 'MANUEL',
    manuel: 'MANUEL',
  },
}

type Nature = 'texte' | 'liste' | 'date' | 'entier' | 'etiquettes'

/** Le nom de colonne du fichier → le champ de la base, et sa nature. */
const COLONNES: Record<string, { champ: string; nature: Nature }> = {
  id: { champ: 'id', nature: 'texte' },
  prénom: { champ: 'firstName', nature: 'texte' },
  nom: { champ: 'lastName', nature: 'texte' },
  civilité: { champ: 'gender', nature: 'liste' },
  téléphone: { champ: 'phone', nature: 'texte' },
  'e-mail': { champ: 'email', nature: 'texte' },
  ville: { champ: 'city', nature: 'texte' },
  'code postal': { champ: 'postal', nature: 'texte' },
  pays: { champ: 'country', nature: 'texte' },
  adresse: { champ: 'address', nature: 'texte' },
  "complément d'adresse": { champ: 'address2', nature: 'texte' },
  type: { champ: 'kind', nature: 'liste' },
  marché: { champ: 'market', nature: 'liste' },
  'couleur disc': { champ: 'personality', nature: 'liste' },
  'étape prospect': { champ: 'prospectStage', nature: 'liste' },
  'étape client': { champ: 'clientStage', nature: 'liste' },
  'étape partenaire': { champ: 'partnerStage', nature: 'liste' },
  métier: { champ: 'profession', nature: 'texte' },
  formation: { champ: 'education', nature: 'texte' },
  'date de naissance': { champ: 'birthDate', nature: 'date' },
  origine: { champ: 'source', nature: 'liste' },
  étiquettes: { champ: 'tags', nature: 'etiquettes' },
  expositions: { champ: 'exposures', nature: 'entier' },
  'dernier contact': { champ: 'lastContact', nature: 'date' },
  note: { champ: 'note', nature: 'texte' },
}

export type Ligne = {
  /** Le numéro dans le fichier, en-tête comprise : celui qu'on voit à l'écran. */
  no: number
  id: string | null
  nom: string
  /** Les champs RENSEIGNÉS seulement. Un champ absent ne sera pas écrit. */
  valeurs: Record<string, unknown>
  erreurs: string[]
}

export type Analyse = {
  /** Les colonnes du fichier qu'on ne sait pas lire. On le DIT. */
  inconnues: string[]
  /** Les colonnes qu'on sait lire et qui manquent. Pas une erreur, une info. */
  absentes: string[]
  lignes: Ligne[]
}

/**
 * LIRE DU TSV, EN RESPECTANT LES GUILLEMETS.
 *
 * 🔴 UNE NOTE PEUT CONTENIR UN RETOUR À LA LIGNE. Le tableur l'entoure alors
 * de guillemets. Découper naïvement sur les sauts de ligne couperait cette
 * note en deux et décalerait **tout le reste du fichier** — silencieusement,
 * et d'autant plus loin qu'on avance.
 */
function lireTsv(texte: string): string[][] {
  const lignes: string[][] = []
  let ligne: string[] = []
  let cellule = ''
  let dansGuillemets = false

  const t = texte.replace(/\r\n?/g, '\n')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (dansGuillemets) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cellule += '"'
          i++
        } else dansGuillemets = false
      } else cellule += c
      continue
    }
    if (c === '"' && cellule === '') dansGuillemets = true
    else if (c === '\t') {
      ligne.push(cellule)
      cellule = ''
    } else if (c === '\n') {
      ligne.push(cellule)
      lignes.push(ligne)
      ligne = []
      cellule = ''
    } else cellule += c
  }
  if (cellule !== '' || ligne.length) {
    ligne.push(cellule)
    lignes.push(ligne)
  }
  return lignes.filter((l) => l.some((c) => c.trim() !== ''))
}

const propre = (s: string) => s.trim().replace(/\s+/g, ' ')
const cle = (s: string) => propre(s).toLowerCase()

export function analyser(texte: string): Analyse {
  const brut = lireTsv(texte)
  if (brut.length === 0) return { inconnues: [], absentes: [], lignes: [] }

  const entetes = brut[0].map(cle)
  const inconnues = brut[0].filter((h, i) => propre(h) !== '' && !COLONNES[entetes[i]])
  const absentes = Object.keys(COLONNES).filter((k) => !entetes.includes(k) && k !== 'id')

  const lignes: Ligne[] = brut.slice(1).map((cellules, n) => {
    const valeurs: Record<string, unknown> = {}
    const erreurs: string[] = []
    let id = ''
    let prenom = ''
    let nom = ''

    entetes.forEach((h, i) => {
      const def = COLONNES[h]
      if (!def) return
      const v = propre(cellules[i] ?? '')
      // 🔴 RÈGLE 1 : une cellule vide ne dit rien, donc on n'écrit rien.
      if (v === '') return

      if (def.champ === 'id') {
        id = v
        return
      }
      if (def.champ === 'firstName') prenom = v
      if (def.champ === 'lastName') nom = v

      if (def.nature === 'liste') {
        const code = CORRESPONDANCES[def.champ]?.[cle(v)]
        // 🔴 RÈGLE 3 : on rejette en nommant, on ne corrige pas en douce.
        if (!code) {
          erreurs.push(`« ${v} » n'est pas une valeur attendue pour « ${propre(brut[0][i])} »`)
          return
        }
        valeurs[def.champ] = code
      } else if (def.nature === 'date') {
        const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : null
        if (!d || Number.isNaN(d.getTime())) {
          erreurs.push(`« ${v} » n'est pas une date au format AAAA-MM-JJ`)
          return
        }
        valeurs[def.champ] = d
      } else if (def.nature === 'entier') {
        const e = Number(v)
        if (!Number.isInteger(e) || e < 0) {
          erreurs.push(`« ${v} » n'est pas un nombre`)
          return
        }
        valeurs[def.champ] = e
      } else if (def.nature === 'etiquettes') {
        valeurs[def.champ] = v.split(',').map(propre).filter(Boolean)
      } else {
        valeurs[def.champ] = v
      }
    })

    // ⚠️ Un prénom est le minimum : sans lui, l'app n'a rien à afficher.
    if (!id && !prenom) erreurs.push('il manque le prénom')

    return {
      no: n + 2,
      id: id || null,
      nom: [prenom, nom].filter(Boolean).join(' ') || (id ? `fiche ${id.slice(-6)}` : '—'),
      valeurs,
      erreurs,
    }
  })

  return { inconnues, absentes, lignes }
}

/**
 * ⚠️ `name` et `initials` SE DÉDUISENT, ils ne se saisissent pas. Les laisser
 * à la main donnerait trois sources pour une même identité — et le jour où
 * elles divergent, on ne sait plus laquelle croire.
 */
export function identite(prenom: string | undefined, nom: string | undefined) {
  const p = (prenom ?? '').trim()
  const n = (nom ?? '').trim()
  const complet = [p, n].filter(Boolean).join(' ')
  return { name: complet, initials: ((p[0] ?? '') + (n[0] ?? '')).toUpperCase() || null }
}
