import { cache } from 'react'
import { db } from './db'
import { sansLeNumero } from './module'
import { appelPourContact } from './appels'
import { activiteCourante } from './activites'
import { destinationDe } from './adresse'

/**
 * MES GENS.
 *
 * 🔴 UNE PERSONNE = UNE LIGNE, JAMAIS DEUX. Quelqu'un peut être client ET en
 * recrutement : c'est un état, pas deux fiches. En base, `kind` dit la
 * relation produit et `prospectStage` dit où en est l'opportunité ; les deux
 * cohabitent sur la même ligne.
 *
 * Et ce qui stagne passe devant : un distributeur ne veut pas PARCOURIR sa
 * liste, il veut savoir QUI L'ATTEND. C'est la seule information qui
 * déclenche un geste.
 *
 * Le « prochain pas » calculé ici est la même logique que le niveau 2-4 du
 * plan du jour de `.ai`. Elle ne dépend que du contact, donc elle vit ici et
 * resservira telle quelle quand le Coach aura son plan.
 */

export type Profil = 'rouge' | 'vert' | 'bleu' | 'jaune'

export type Personne = {
  id: string
  prenom: string
  initiales: string
  /** Le libellé lisible du stade, jamais l'étiquette de base. */
  etape: string
  /** Ce qu'il y a à faire, et pourquoi. */
  quoiMaintenant: string
  joursSansRien: number
  /**
   * Depuis combien de jours cette personne est dans le carnet.
   *
   * ⚠️ CE N'EST PAS UNE DURÉE DE SILENCE, c'est une durée de PRÉSENCE. Elle
   * ne sert qu'à départager ceux qui n'ont jamais été contactés, dont
   * `joursSansRien` vaut 999 à tous.
   */
  joursDepuisAjout: number
  profil: Profil | null
  /** CHAUD · TIEDE · FROID, ou null quand personne ne l'a dit. */
  marche: 'CHAUD' | 'TIEDE' | 'FROID' | null
  /** Les étiquettes libres. Elles descendent sous la phrase, dans la liste. */
  etiquettes: string[]
  /**
   * L'étape BRUTE, telle que la base la nomme — `NOUVEAU`, `DEMARRAGE`…
   *
   * ⚠️ `etape` juste au-dessus est le LIBELLÉ, fait pour être lu. Filtrer
   * dessus marcherait jusqu'au jour où quelqu'un corrige une majuscule.
   */
  etapeCle: string | null
  /**
   * CE QUI MANQUE DANS SA FICHE, en toutes lettres.
   *
   * 🔴 Calculé ICI et pas à l'écran : le jour où un champ s'ajoute, un seul
   * endroit change. Recopié dans la page qui l'affiche et dans celle qui
   * compte, les deux finiraient par ne plus compter la même chose.
   */
  manques: string[]
  chaud: boolean
  client: boolean
  partenaire: boolean
  /**
   * OÙ ELLE EST, ET AVEC QUELLE PRÉCISION.
   *
   * 🔴 `null` QUAND ON NE SAIT PAS, et ce n'est pas un détail : mesuré le
   * 17 novembre 2026, **17 contacts sur 44 n'ont aucune position**. Une carte
   * qui les placerait « quelque part » par défaut raconterait une histoire
   * fausse ; elle doit dire combien de gens elle ne montre PAS.
   *
   * ⚠️ `precise` DISTINGUE UNE RUE D'UNE VILLE. 26 des 27 positions viennent
   * du centre de la commune, parce que c'est tout ce qu'on savait d'eux. Un
   * point net sur un centre-ville prétendrait connaître leur rue — d'où le
   * halo large pour ceux-là. La précision n'est pas une colonne : elle se lit
   * sur l'adresse, qui est là ou pas.
   */
  ou: { lat: number; lng: number; precise: boolean } | null
  /**
   * LE NOM COMPLET, pour la RECHERCHE — jamais pour l'affichage.
   *
   * 🧭 La liste montre le prénom, et c'est voulu : on parle de « Audrey »,
   * pas de « Audrey Renard ». Mais on la CHERCHE aussi par son nom de
   * famille, et `prenom` seul ne le trouverait pas.
   */
  nomComplet: string
  /** Sa ville, pour la recherche et pour la bulle de la carte. */
  ville: string | null
  /**
   * SA RUE, et uniquement pour ÉTIQUETER le bouton d'itinéraire.
   *
   * 🔴 LE BOUTON ET LA ROUTE NE VEULENT PAS LA MÊME CHAÎNE. La route veut
   * « 15 rue de la République 69002 Lyon » — le code postal lève l'ambiguïté
   * entre deux communes du même nom. Le bouton, lui, veut « 15 rue de la
   * République » : un code postal sur un bouton de téléphone est du bruit,
   * et la chaîne complète serait coupée en bouillie.
   *
   * ⚠️ D'où deux champs et pas un. Les faire porter par la même valeur
   * obligeait à choisir entre une route imprécise et un bouton illisible.
   */
  rue: string | null
  /**
   * OÙ MÈNE SON ITINÉRAIRE, en toutes lettres — « Toulouse », ou
   * « 15 rue de la République 69002 Lyon ». Null quand on ne sait pas.
   *
   * 🔴 C'EST CE TEXTE QUI S'AFFICHE SUR LE BOUTON. 25 contacts sur 26 n'ont
   * qu'une ville : la route mène au centre de la commune, et un bouton
   * « Itinéraire » tout court laisserait croire qu'on connaît leur rue.
   */
  destination: string | null
  /** La compétence que cette étape demande, et le module qui l'enseigne. */
  preparer: { competence: string; moduleId: string; moduleNumero: number; moduleTitre: string } | null
  /**
   * L'appel que son étape IMPOSE, et ce qu'il faut en obtenir.
   *
   * C'est l'autre moitié de la boucle : le module dit quoi apprendre, l'appel
   * dit quoi répéter — sur cette personne-là, pas sur un prospect imaginaire.
   */
  appel: { id: string; titre: string; ask: string } | null
}

/* ── Vocabulaire ──────────────────────────────────────────────────────── */

const ETAPE: Record<string, string> = {
  NOUVEAU: 'Nouveau',
  INVITATION: 'Invitation',
  PRESENTATION: 'Présentation',
  SUIVI: 'Suivi',
  CLOSING: 'Closing',
  DEMARRAGE: 'Démarrage',
  FORMATION: 'Formation',
  ACTIF: 'Actif',
  LEADER: 'Leader',
}

/**
 * Le stade d'une personne → la compétence qu'il demande.
 *
 * Ce n'est pas une donnée, c'est une correspondance que j'écris : la noter
 * ici, en toutes lettres, vaut mieux que la disperser dans des `if`. Elle
 * est presque une identité, parce que le vocabulaire des compétences a été
 * bâti sur les mêmes étapes du métier — `invitation` pour l'invitation,
 * `suivi` pour le suivi. Seul « closing » s'appelle `conclusion`.
 */
const COMPETENCE_DE_L_ETAPE: Record<string, string> = {
  NOUVEAU: 'liste-noms',
  INVITATION: 'invitation',
  PRESENTATION: 'presentation',
  SUIVI: 'suivi',
  CLOSING: 'conclusion',
  DEMARRAGE: 'demarrage',
  FORMATION: 'duplication',
  ACTIF: 'leadership',
  LEADER: 'leadership',
}

const initialesDe = (nom: string, fournies: string | null) =>
  fournies?.trim() ||
  nom
    .split(/\s+/)
    .map((m) => m[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

/* ── Le prochain pas ──────────────────────────────────────────────────── */

/**
 * Une phrase, et sa raison. Jamais « Invitation · 12 jours » : un libellé
 * d'état ne déclenche rien, une raison oui.
 */
/**
 * 🔴 EXPORTÉE POUR ÊTRE CONTRÔLÉE, pas pour être appelée d'ailleurs.
 *
 * `scripts/verifier-portrait.mjs` la fait tourner sur toutes les combinaisons
 * de population, d'étape et d'ancienneté, et exige qu'aucune phrase ne porte
 * d'accord de genre. Sans export, le garde ne pourrait que relire le fichier
 * — et relire du texte, c'est deviner.
 */
export function prochainPas(c: {
  kind: string
  prenom: string
  prospectStage: string | null
  partnerStage: string | null
  exposures: number
  jours: number | null
}): string {
  const j = c.jours

  /**
   * 🔴 DEUX VARIABLES, PARCE QU'IL Y A DEUX GRAMMAIRES.
   *
   * Une seule les portait toutes les deux — « il y a 3 jours » et « jamais
   * contacté » — et les phrases étaient écrites pour la première. Résultat,
   * vu à l'écran le 6 novembre 2026 après l'import de trente contacts :
   *
   *   « Partenaire sans nouvelles depuis jamais contacté »
   *   « Client sans contact jamais contacté »
   *   « Invité jamais contacté, jamais relancé »
   *
   * ⚠️ ET UNE ÉTAIT FAUSSE MÊME AVEC UNE DATE : « sans nouvelles DEPUIS il y
   * a 3 jours ». Le défaut dormait depuis le début ; il a fallu des contacts
   * **sans dernier échange** pour qu'il se voie — aucun des quatre vrais n'en
   * était dépourvu.
   *
   * 🧭 `quand` répond à « ça s'est passé QUAND ? », `depuis` à « ça dure
   * depuis COMBIEN ? ». Une phrase choisit l'une ou l'autre, jamais les deux,
   * et `jamais` se traite à part parce que ce n'est pas une date.
   */
  const jamais = j === null
  const quand = j === 0 ? "aujourd'hui" : `il y a ${j} jour${(j ?? 0) > 1 ? 's' : ''}`
  const depuis = j === 0 ? "aujourd'hui" : `depuis ${j} jour${(j ?? 0) > 1 ? 's' : ''}`
  const dort = jamais || (j as number) >= 5

  /**
   * ── 🔴 CES PHRASES NE S'ACCORDENT PLUS AU GENRE (18 novembre 2026) ──────
   *
   * Vu par Patrice sur la fiche d'Audrey Renard : **« Partenaire jamais
   * contacté »**. Et ce n'était pas un oubli isolé — la famille entière en
   * portait : « jamais contacté », « jamais recontacté », « Invité »,
   * « Nouveau partenaire », « Partenaire actif », « soutiens-LE », « Ajouté
   * à ta liste ».
   *
   * 🧭 ON NE THREADE PAS LA CIVILITÉ JUSQU'ICI, ON RETIRE L'ACCORD. Mesuré le
   * même jour : **15 contacts sur 43 n'ont aucune civilité**, soit une fiche
   * sur trois — accorder « par défaut » mettrait une femme au masculin une
   * fois sur trois, en silence. Et `prochainPas` sert AUSSI la liste et la
   * carte : y faire passer le genre voudrait dire le charger partout, pour
   * un résultat faux un tiers du temps.
   *
   * Les tournures sans participe ni adjectif accordable marchent pour tout le
   * monde — c'est exactement la technique de `lib/portrait.ts`, et
   * `scripts/verifier-portrait.mjs` tient les deux au `prebuild`.
   */
  // 🔴 DEUX PHRASES, UN POINT — JAMAIS DE TIRET ENTRE ELLES (règle d'affichage,
  // Patrice 1ᵉʳ janv. 2027). L'observation et l'action se séparent par un point
  // et une majuscule, jamais par un tiret cadratin, dans toutes les phrases ci-dessous.
  if (c.kind === 'PARTENAIRE') {
    if (c.partnerStage === 'DEMARRAGE') {
      // Le texte de `.ai` disait « cadre ses 48 premières heures » quel que
      // soit le temps écoulé. Vu sur de vraies données, ça donnait cette
      // phrase au-dessus de « dernier échange 94 j ». Un coach qui ignore
      // trois mois de silence n'est pas crédible.
      if (jamais) return `En démarrage, aucun contact. Ses 48 premières heures commencent maintenant.`
      // ⚠️ RACCOURCIE le 7 novembre 2026. C'était la seule phrase sur 31 à
      // prendre TROIS lignes (107 px contre 89), et c'est un texte à moi,
      // pas une donnée : on le réécrit plutôt que de le couper. La raison
      // est gardée — le lancement a calé — en quatre mots au lieu de neuf.
      return dort
        ? `En démarrage, sans nouvelles ${depuis}. Son lancement a calé, reprends contact.`
        : `Démarrage récent. Cadre ses 48 premières heures.`
    }
    if (jamais) return `Partenaire, aucun contact. Reste présent, valorise sa progression.`
    return dort
      ? `Partenaire sans nouvelles ${depuis}. Reste présent, valorise sa progression.`
      : `Partenaire en activité. Sois présent, c'est là que la duplication se joue.`
  }
  if (c.kind === 'CLIENT') {
    if (jamais) return `Aucun contact depuis l'achat. Prends des nouvelles, ou propose l'activité.`
    return dort
      ? `Sans contact ${depuis}. Prends des nouvelles, ou propose l'activité.`
      : `Fidélise, et garde la porte de l'activité ouverte.`
  }

  switch (c.prospectStage) {
    case 'CLOSING':
      return `En phase de décision. Propose-lui de démarrer maintenant.`
    case 'SUIVI':
      return c.exposures >= 4
        ? `${c.exposures} expositions. C'est le moment de proposer de décider.`
        : `${c.exposures} exposition${c.exposures > 1 ? 's' : ''}. Encore un contact ou deux avant de conclure.`
    case 'PRESENTATION':
      if (jamais) return `Présentation faite, sans suite. La fortune est dans le suivi.`
      return dort
        ? `Présentation faite ${quand}, sans suite. La fortune est dans le suivi.`
        : `Présentation faite. Reviens vers cette personne, le suivi décide de tout.`
    case 'INVITATION':
      // ⚠️ « Invité » s'accorde, « Invitation envoyée » non.
      if (jamais) return `Invitation envoyée, aucune relance.`
      return dort
        ? `Invitation envoyée ${quand}, aucune relance.`
        : `A réagi à ton invitation. Propose d'en voir plus.`
    default:
      return j === null
        ? `Dans ta liste, rien d’envoyé. Lance la conversation.`
        : // ⚠️ PAS « Nouveau dans ta liste » : « nouveau » s'accorde. Et pas
          // non plus « Nouveau nom », qui serait juste — le garde ne sait pas
          // distinguer les deux, et une exception qu'on lui apprend est une
          // porte qu'on lui ouvre.
          `Dans ta liste depuis peu. Crée la curiosité.`
  }
}

/* ── La liste ─────────────────────────────────────────────────────────── */

/**
 * L'activité à laquelle rattacher un nouveau contact.
 *
 * En base, `mlmBusinessId` est obligatoire : un contact appartient toujours
 * à une activité. On prend celle que le distributeur a choisie comme active,
 * sinon la première. Sans aucune activité, on ne peut pas ajouter de nom, et
 * l'écran doit le dire plutôt que d'échouer.
 */
export const activiteDe = cache(
  async (
    userId: string,
  ): Promise<{ id: string; nom: string; produit: string | null; story: string | null } | null> => {
      // 🔴 UNE SEULE SOURCE dit qui est l'activité courante : `lib/activites.ts`.
      // Ce bloc la recopiait — et c'est en recopiant qu'on finit par oublier :
      // dans `.ai`, huit endroits sur trente-neuf avaient oublié de lire le choix
      // et prenaient la première activité venue. On demande donc l'identifiant,
      // puis on va chercher les champs dont CET appelant a besoin.
      const courante = await activiteCourante(userId)
      if (!courante) return null
      const details = await db.userMlmBusiness.findUnique({
        where: { id: courante.id },
        select: { produit: true, story: true },
      })
      return {
        id: courante.id,
        nom: courante.nom,
        produit: details?.produit ?? null,
        story: details?.story ?? null,
      }
  },
)

export const gensDe = cache(async (userId: string): Promise<Personne[]> => {
  const [contacts, modules] = await Promise.all([
    db.contact.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true, name: true, firstName: true, initials: true, kind: true,
        personality: true, market: true, prospectStage: true, partnerStage: true,
        exposures: true, lastContact: true,
        /**
         * 🔴 LU DEPUIS LE 14 NOVEMBRE 2026, et c'est l'horloge de ceux qu'on
         * n'a JAMAIS contactés. `joursSansRien` vaut 999 pour eux : un même
         * nombre pour trente-deux personnes, donc aucun ordre entre elles.
         * Tant que l'accueil n'en montrait qu'un COMPTE, ça n'avait pas
         * d'importance ; dès qu'il montre les gens un par un, il faut savoir
         * lequel attend depuis le plus longtemps.
         *
         * 🧭 Et ça corrige une injustice que le compte cachait : quelqu'un
         * ajouté hier et jamais contacté n'est pas en retard, on vient de
         * l'inscrire. Quelqu'un ajouté il y a sept mois, si.
         */
        createdAt: true,
        // 🔴 LUS DEPUIS LE 6 NOVEMBRE 2026, et pas pour les afficher : pour
        // savoir CE QUI MANQUE. Mesuré sur 13 contacts : 7 téléphones,
        // 8 e-mails, 5 villes, 2 métiers. Une fiche vide ne se voit pas tant
        // que rien ne la compte.
        phone: true, email: true, city: true, profession: true, note: true,
        tags: true,
        // 🔴 LUS DEPUIS LE 17 NOVEMBRE 2026 — les colonnes, elles, existaient
        // en base depuis V1 et personne ne les écrivait ni ne les lisait.
        // `address` ne sert PAS à l'afficher : il dit si la position vient
        // d'une rue ou du centre d'une commune.
        lat: true, lng: true, address: true, postal: true,
      },
    }),
    // Les modules publiés, pour relier une étape à la leçon qui la prépare.
    db.lmsModule.findMany({
      where: { published: true },
      orderBy: { position: 'asc' },
      select: { id: true, title: true, competenceId: true },
    }),
  ])

  const moduleDeCompetence = new Map(
    modules.filter((m) => m.competenceId).map((m, _i) => [m.competenceId as string, m]),
  )
  const numeroDe = new Map(modules.map((m, i) => [m.id, i + 1]))

  return contacts.map((c): Personne => {
    const jours = c.lastContact
      ? Math.floor((Date.now() - new Date(c.lastContact).getTime()) / 86_400_000)
      : null
    const prenom = c.firstName?.trim() || c.name.split(/\s+/)[0]
    // Pour un partenaire, c'est son stade de partenaire qui compte ; son
    // `prospectStage` est le souvenir de la façon dont il est arrivé.
    const stade = c.kind === 'PARTENAIRE' ? c.partnerStage : c.prospectStage
    const slug = stade ? COMPETENCE_DE_L_ETAPE[stade] : undefined
    const mod = slug ? moduleDeCompetence.get(slug) : undefined

    return {
      id: c.id,
      prenom,
      initiales: initialesDe(c.name, c.initials),
      marche: c.market ?? null,
      etiquettes: c.tags ?? [],
      etapeCle: stade ?? null,
      /**
       * ⚠️ CINQ CHAMPS, PAS QUARANTE. On ne compte comme « manquant » que ce
       * qui change quelque chose : de quoi le joindre (téléphone, e-mail), de
       * quoi savoir comment l'aborder (marché, couleur), et ce qu'il fait. Le
       * reste de la table peut rester vide sans que ça coûte rien à personne,
       * et le signaler ferait du bruit au lieu d'une liste de choses à faire.
       */
      manques: [
        !c.phone && 'téléphone',
        !c.email && 'e-mail',
        !c.market && 'marché',
        !c.personality && 'couleur',
        !c.profession && 'métier',
      ].filter((m): m is string => Boolean(m)),
      etape: stade ? (ETAPE[stade] ?? stade) : 'Sans étape',
      quoiMaintenant: prochainPas({
        kind: c.kind,
        prenom,
        prospectStage: c.prospectStage,
        partnerStage: c.partnerStage,
        exposures: c.exposures,
        jours,
      }),
      // Jamais contacté = la plus longue attente qui soit, pas zéro.
      joursSansRien: jours ?? 999,
      joursDepuisAjout: Math.floor((Date.now() - c.createdAt.getTime()) / 86_400_000),
      profil: c.personality ? (c.personality.toLowerCase() as Profil) : null,
      chaud: c.market === 'CHAUD',
      client: c.kind === 'CLIENT',
      partenaire: c.kind === 'PARTENAIRE',
      ou:
        typeof c.lat === 'number' && typeof c.lng === 'number'
          ? { lat: c.lat, lng: c.lng, precise: Boolean(c.address) }
          : null,
      nomComplet: c.name,
      ville: c.city?.trim() || null,
      rue: c.address?.trim() || null,
      destination: destinationDe({ address: c.address, postal: c.postal, city: c.city }),
      preparer: mod
        ? {
            competence: slug as string,
            moduleId: mod.id,
            moduleNumero: numeroDe.get(mod.id) ?? 0,
            moduleTitre: sansLeNumero(mod.title),
          }
        : null,
      appel: (() => {
        const a = appelPourContact({
          kind: c.kind,
          prospectStage: c.prospectStage,
          partnerStage: c.partnerStage,
        })
        return a ? { id: a.id, titre: a.titre, ask: a.ask } : null
      })(),
    }
  })
})
