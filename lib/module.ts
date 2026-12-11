import { cache } from 'react'
import { db } from './db'
import { couvertureModule, scenePaysage } from './couverture'

/**
 * UN MODULE, ET UNE LEÇON DEDANS.
 *
 * 🔴 Le quiz n'est JAMAIS verrouillé. La maquette le dit mot pour mot :
 * « Prévu après les 6 leçons, mais tu peux le tenter quand tu veux. »
 * Un cadenas rendrait l'app inutile exactement au moment où elle sert, et
 * un bouton grisé est un cadenas déguisé.
 *
 * Le corps d'une leçon est un tableau de blocs BlockNote :
 *   { type: 'paragraph' | 'heading' | 'bulletListItem',
 *     props?: { level }, content: [{ text, styles? }] }
 * On le traduit ici une fois pour toutes, pour que l'écran ne connaisse
 * jamais la forme de la base.
 */

export type Morceau = { texte: string; gras: boolean }
export type Bloc =
  | { genre: 'titre'; niveau: number; morceaux: Morceau[] }
  | { genre: 'paragraphe'; morceaux: Morceau[] }
  | { genre: 'puce'; morceaux: Morceau[] }

export type EtatLecon = 'lue' | 'a-lire'

export type LeconBreve = {
  id: string
  numero: number
  titre: string
  intro: string | null
  etat: EtatLecon
  /**
   * LE TEMPS D'ÉCOUTE DE CETTE LEÇON, EN MINUTES ENTIÈRES.
   *
   * 🔴 IL VIENT DE L'AUDIO, PAS DE `durationMin`. Ce champ existe au schéma et
   * vaut **0 sur les 71 leçons** : il n'a jamais été rempli. La seule mesure
   * qu'on ait est la durée des pistes, et `lib/parcours.ts` s'en sert déjà pour
   * la durée d'un module — deux sources pour la même question finiraient par se
   * contredire d'un écran à l'autre.
   *
   * ⚠️ C'est le temps d'ÉCOUTE : qui lit va environ 25 % plus vite. À cette
   * précision-là ça reste juste, et c'est ce que la couverture annonce déjà.
   *
   * ⚠️ `0` VEUT DIRE « PAS D'AUDIO », et rien d'autre : voir `minutesDe`.
   */
  minutes: number
}

export type QuizBref = {
  id: string
  titre: string
  questions: number
  seuil: number
  /** null = jamais tenté. */
  meilleurScore: number | null
  valide: boolean
}

/** Une perspective clé de la carte mentale : un titre, ses points. */
export type Perspective = { titre: string; points: string[] }
export type CarteMentale = { perspectives: Perspective[] }

/**
 * LA CARTE MENTALE, VALIDÉE À LA LECTURE.
 *
 * 🔴 C'EST UNE COLONNE JSON, DONC UN CONTRAT QUE PERSONNE NE FAIT RESPECTER.
 * Prisma rend `JsonValue` : la base accepterait `42`, `"bonjour"` ou un objet
 * à moitié rempli, et l'écran tomberait à l'affichage avec une erreur qui
 * désignerait le composant au lieu de la donnée.
 *
 * ⚠️ ON REJETTE SILENCIEUSEMENT CE QUI NE TIENT PAS DEBOUT — une perspective
 * sans titre, ou sans aucun point. L'écran n'affiche alors pas la carte, ce
 * qui est la vérité : il n'y en a pas. Mieux vaut une section absente qu'une
 * section vide qui a l'air cassée.
 */
function enCarte(brut: unknown): CarteMentale | null {
  if (!brut || typeof brut !== 'object') return null
  const liste = (brut as { perspectives?: unknown }).perspectives
  if (!Array.isArray(liste)) return null
  const perspectives = liste
    .map((x) => {
      const o = x as { titre?: unknown; points?: unknown }
      return {
        titre: typeof o?.titre === 'string' ? o.titre : '',
        points: Array.isArray(o?.points)
          ? o.points.filter((s): s is string => typeof s === 'string' && s !== '')
          : [],
      }
    })
    .filter((p) => p.titre !== '' && p.points.length > 0)
  return perspectives.length ? { perspectives } : null
}

export type ModuleComplet = {
  id: string
  numero: number
  titre: string
  competence: string | null
  /** La quatrième de couverture. `null` tant qu'elle n'est pas écrite. */
  description: string | null
  carteMentale: CarteMentale | null
  /** Le temps d'écoute du module entier, somme de ses leçons. */
  minutes: number
  lecons: LeconBreve[]
  lues: number
  quiz: QuizBref | null
  /** L'entraînement qui travaille la même compétence, s'il existe. */
  exercice: { slug: string; titre: string } | null
  /**
   * LES DEUX MODULES VOISINS, POUR LES CHEVRONS DE LA COUVERTURE.
   *
   * Patrice, le 20 novembre 2026 : *« dans la page d'accueil d'un module,
   * comme sur l'audio, je veux des chevrons à droite et à gauche pour naviguer
   * d'un module au suivant sans repasser par la page d'accueil d'Apprendre »*.
   *
   * 🧭 ILS SE DÉDUISENT DE `ordreDesModules()`, QUI EST DÉJÀ CHARGÉ ICI pour
   * calculer `numero`. Les voisins ne coûtent donc aucune requête de plus — et
   * surtout, l'ordre reste énoncé à UN endroit : le jour où un module est
   * dépublié, le numéro affiché et les chevrons restent d'accord sans que
   * personne ait à y penser.
   *
   * ⚠️ `null` aux deux bouts : la couverture du module 1 n'a pas de chevron
   * gauche, celle du module 11 pas de chevron droit. Un chevron qui ne mène
   * nulle part est pire qu'un chevron absent.
   */
  precedent: Voisin | null
  suivant: Voisin | null
  /** Tous les modules publiés, dans l'ordre : ce que le carrousel fait défiler. */
  freres: Voisin[]
}

/** Un module voisin : de quoi l'atteindre ET de quoi le montrer. */
export type Voisin = { id: string; numero: number; titre: string }

/* ── Traduction des blocs ─────────────────────────────────────────────── */

type BlocBrut = { type?: string; props?: { level?: number }; content?: unknown }

/**
 * 🔴 LES EMOJI SONT RETIRÉS DU TEXTE DES LEÇONS (19 novembre 2026).
 *
 * Patrice : *« je viens de voir un emoji de couleur dans action 24h, et
 * surtout pas de couleurs dans le texte de la liseuse »*. Le `🎯` est dans le
 * CONTENU, en base, avant « Action 24h » — et il y est dans **chacune** des
 * 71 leçons.
 *
 * 🧭 ON FILTRE AU RENDU PLUTÔT QUE DE NETTOYER LA BASE, et c'est le choix qui
 * tient dans le temps : un nettoyage règle les 71 leçons d'aujourd'hui, ce
 * garde règle aussi la 72ᵉ. Le texte d'une liseuse n'a qu'une encre, et un
 * pictogramme en couleur au milieu d'un paragraphe est une encre de plus que
 * la personne n'a pas choisie.
 *
 * ⚠️ IL RESTE DANS LA BASE, donc dans l'admin et dans l'audio. Ce n'est pas un
 * oubli : l'admin montre ce qui est écrit, et le lecteur ne prononce pas les
 * pictogrammes. Si on veut les retirer pour de bon, c'est une migration de
 * contenu, et elle se fait à part.
 *
 * ⚠️ LA PLAGE S'ARRÊTE AVANT LES TIRETS ET LES GUILLEMETS. Les leçons sont
 * pleines de « » et de —, qui vivent sous U+2600 : les emporter rendrait le
 * texte illisible pour retirer un pictogramme.
 */
const EMOJI =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{20E3}\u{200D}]/gu

function morceaux(brut: unknown): Morceau[] {
  if (!Array.isArray(brut)) return []
  const sortie = brut
    .map((m) => {
      const o = m as { text?: string; styles?: { bold?: boolean } }
      // ⚠️ Les espaces se recollent APRÈS le retrait : « 🎯 Action » laisserait
      // sinon une phrase qui commence par un blanc, et l'alinéa se verrait.
      const texte = String(o?.text ?? '')
        .replace(EMOJI, '')
        .replace(/[ \t]{2,}/g, ' ')
      return { texte, gras: o?.styles?.bold === true }
    })
    .filter((m) => m.texte !== '')
  if (sortie[0]) sortie[0].texte = sortie[0].texte.replace(/^[ \t]+/, '')
  return sortie.filter((m) => m.texte !== '')
}

export function enBlocs(contenu: unknown): Bloc[] {
  if (!Array.isArray(contenu)) return []
  const blocs: Bloc[] = []
  for (const b of contenu as BlocBrut[]) {
    const m = morceaux(b?.content)
    if (m.length === 0) continue
    if (b.type === 'heading') blocs.push({ genre: 'titre', niveau: b.props?.level ?? 2, morceaux: m })
    else if (b.type === 'bulletListItem') blocs.push({ genre: 'puce', morceaux: m })
    else blocs.push({ genre: 'paragraphe', morceaux: m })
  }
  return blocs
}

/* ── Le numéro affiché d'un module ────────────────────────────────────── */

/**
 * La position en base commence à 0, et l'humain compte à partir de 1. On
 * déduit le numéro du RANG dans la liste publiée, comme l'écran Parcours :
 * si un module était un jour dépublié, les deux écrans resteraient d'accord.
 */
const ordreDesModules = cache(async (): Promise<{ id: string; titre: string }[]> => {
  /**
   * 🔴 LE TITRE EN PLUS DE L'IDENTIFIANT, DEPUIS LE 21 NOVEMBRE 2026. Les
   * chevrons n'avaient besoin que d'une adresse ; le carrousel, lui, MONTRE
   * les couvertures voisines — donc il lui faut de quoi les composer, titre
   * compris. Une requête qui sélectionnait déjà ces lignes n'a qu'un champ de
   * plus à rapporter.
   */
  const l = await db.lmsModule.findMany({
    where: { published: true },
    orderBy: { position: 'asc' },
    select: { id: true, title: true },
  })
  return l.map((m) => ({ id: m.id, titre: sansLeNumero(m.title) }))
})

/** Retire le « Module 8 — » que les titres portent déjà en base. */
export const sansLeNumero = (titre: string) =>
  titre.replace(/^\s*Module\s*\d+\s*[—–\-:·.]?\s*/i, '').trim() || titre

/**
 * Retire le « Quiz — » que les titres de quiz portent déjà en base.
 *
 * 🔴 La carte affichait « Quiz — Quiz — Comprendre la Profession », sur les
 * 11 modules. Le défaut n'était pas 11 titres mal saisis : les 11 quiz
 * portent exactement `Quiz — <sujet>`, et on ne retirait qu'UN préfixe sur
 * les deux que la base porte. Le mot appartient à l'interface, les données
 * ne portent que le sujet, sinon le libellé de la carte dépend de ce qui a
 * été tapé dans l'admin.
 *
 * Mesuré le 2 novembre 2026 : aucun des 71 titres de leçon ne porte de
 * préfixe (ni « Leçon 3 », ni « 3. »), donc la famille s'arrête à ce mot-là.
 *
 * 🔴 Le `\b` n'est pas décoratif. Sans lui, « Quizz mal orthographié »
 * devenait « z mal orthographié » : le motif mordait à l'intérieur d'un mot
 * plus long. C'est la faute attrapée par un témoin avant le déploiement, la
 * même que `mage\/` qui matchait `image/`. `sansLeNumero` n'en a pas besoin :
 * son `\d+` lui sert de garde.
 */
export const sansLeMotQuiz = (titre: string) =>
  titre.replace(/^\s*quiz\b\s*[—–\-:·.]?\s*/i, '').trim() || titre

/* ── Le module ────────────────────────────────────────────────────────── */

export const moduleDe = cache(
  async (userId: string, moduleId: string): Promise<ModuleComplet | null> => {
    const m = await db.lmsModule.findFirst({
      where: { id: moduleId, published: true },
      select: {
        id: true,
        title: true,
        description: true,
        carteMentale: true,
        competence: {
          select: {
            label: true,
            scenarios: {
              where: { actif: true },
              orderBy: { position: 'asc' },
              select: { slug: true, titre: true },
              take: 1,
            },
          },
        },
        lessons: {
          where: { published: true },
          orderBy: { position: 'asc' },
          select: { id: true, kind: true, title: true, intro: true, passThreshold: true, _count: { select: { questions: true } } },
        },
      },
    })
    if (!m) return null

    const [faites, tentatives, ordre, audios] = await Promise.all([
      db.userLessonProgress.findMany({
        where: { userId, done: true, lesson: { moduleId } },
        select: { lessonId: true },
      }),
      db.userQuizAttempt.findMany({
        where: { userId, lesson: { moduleId } },
        select: { lessonId: true, score: true, passed: true },
      }),
      ordreDesModules(),
      /**
       * ⚠️ UNE SEULE VOIX, et c'est la mesure de `lib/parcours.ts` qui le
       * permet : Dorian et Solène ne diffèrent que de **2 %** sur la durée
       * totale (9 h 43 contre 9 h 58). Prendre les deux et moyenner coûterait
       * une requête de plus pour un résultat arrondi à la même minute.
       */
      db.leconAudio.findMany({
        where: { voix: 'dorian', lesson: { moduleId } },
        select: { lessonId: true, secondes: true },
      }),
    ])
    const lue = new Set(faites.map((f) => f.lessonId))
    const secondes = new Map(audios.map((a) => [a.lessonId, a.secondes]))

    /**
     * 🔴 `0` DOIT VOULOIR DIRE « PAS D'AUDIO », ET RIEN D'AUTRE. Un simple
     * arrondi laisserait une piste de vingt secondes rendre 0 elle aussi, et
     * l'écran tairait alors une durée qui existe — en ayant l'air de suivre la
     * règle. Les 71 leçons font 6 à 15 minutes, donc le cas n'arrive pas
     * aujourd'hui ; il n'a pas à dépendre de ça.
     */
    const minutesDe = (id: string) => {
      const s = secondes.get(id)
      if (s === undefined) return 0
      return Math.max(1, Math.round(s / 60))
    }

    const lecons: LeconBreve[] = m.lessons
      .filter((l) => l.kind === 'LESSON')
      .map((l, i) => ({
        id: l.id,
        numero: i + 1,
        titre: sansLeNumero(l.title),
        intro: l.intro,
        etat: lue.has(l.id) ? 'lue' : 'a-lire',
        minutes: minutesDe(l.id),
      }))

    /** Le rang du module dans la liste publiée : son numéro moins un. */
    const i = ordre.findIndex((x) => x.id === m.id)
    const q = m.lessons.find((l) => l.kind === 'QUIZ')
    const siennes = q ? tentatives.filter((t) => t.lessonId === q.id) : []

    return {
      id: m.id,
      numero: i + 1,
      titre: sansLeNumero(m.title),
      competence: m.competence?.label ?? null,
      description: m.description,
      carteMentale: enCarte(m.carteMentale),
      // ⚠️ La somme des leçons, et non une mesure à part : deux sources pour
      // la même durée finiraient par se contredire d'un écran à l'autre.
      minutes: lecons.reduce((n, l) => n + l.minutes, 0),
      lecons,
      lues: lecons.filter((l) => l.etat === 'lue').length,
      quiz: q
        ? {
            id: q.id,
            titre: sansLeMotQuiz(sansLeNumero(q.title)),
            questions: q._count.questions,
            seuil: q.passThreshold ?? 80,
            meilleurScore: siennes.length ? Math.max(...siennes.map((t) => t.score)) : null,
            valide: siennes.some((t) => t.passed),
          }
        : null,
      exercice: m.competence?.scenarios[0] ?? null,
      // ⚠️ `?? null` et non `|| null` : `ordre[-1]` vaut `undefined`, pas une
      // chaîne vide, mais le jour où un identifiant serait vide on ne veut pas
      // qu'il se transforme silencieusement en « pas de voisin ».
      /**
       * ⚠️ `?? null` et non `|| null` : `ordre[-1]` vaut `undefined`, pas une
       * chaîne vide, mais le jour où un identifiant serait vide on ne veut
       * pas qu'il se transforme silencieusement en « pas de voisin ».
       *
       * 🔴 ET LE VOISIN PORTE SON NUMÉRO ET SON TITRE depuis le carrousel : la
       * couverture voisine doit être composée, pas seulement atteinte.
       */
      precedent: voisin(ordre, i - 1),
      suivant: voisin(ordre, i + 1),
      /**
       * 🔴 LES ONZE, ET PAS SEULEMENT LES DEUX VOISINES (21 novembre 2026).
       *
       * Le carrousel n'en rendait que trois — précédente, courante, suivante.
       * Patrice, sur son téléphone : *« ça accroche, et celle de droite met du
       * temps à arriver quand je glisse »*. Normal : avec trois diapositives,
       * glisser déclenchait une NAVIGATION, et la suivante n'existait qu'après
       * la réponse du serveur. Sur l'étagère d'Apprendre, où rien ne navigue,
       * le même geste est fluide — c'est la comparaison qui l'a révélé.
       *
       * 🧭 Avec les onze, le glissement n'attend plus rien : il défile dans
       * une liste déjà là. La navigation se fait APRÈS, et quand la page
       * arrive, le carrousel se recentre sur la diapositive où l'on est déjà.
       */
      freres: ordre.map((x, k) => ({ id: x.id, numero: k + 1, titre: x.titre })),
    }
  },
)

/**
 * Le module voisin, avec de quoi dessiner sa couverture.
 *
 * ⚠️ Il rend `null` hors des bornes, et c'est ce `null` qui fait qu'il n'y a
 * pas de diapositive à gauche du module 1 ni à droite du 11 : le carrousel
 * bute alors, et c'est juste — une couverture qui ne mène nulle part serait
 * pire qu'une couverture absente.
 */
function voisin(ordre: { id: string; titre: string }[], i: number): Voisin | null {
  const v = ordre[i]
  return v ? { id: v.id, numero: i + 1, titre: v.titre } : null
}

/* ── Une leçon ────────────────────────────────────────────────────────── */

export type LeconComplete = {
  id: string
  numero: number
  surCombien: number
  titre: string
  intro: string | null
  blocs: Bloc[]
  lue: boolean
  moduleId: string
  moduleNumero: number
  moduleTitre: string
  /** La leçon suivante, ou le quiz quand c'était la dernière. */
  suite: { id: string; eyebrow: string; titre: string } | null
  /**
   * LES DEUX VOISINES, POUR LE FEUILLETAGE LATÉRAL.
   *
   * 🔴 ELLES NE SE DÉDUISENT PAS DE `suite`, et c'est voulu. Le bouton du bas
   * fait AVANCER DANS LE MODULE : arrivé à la dernière leçon, sa suite est le
   * quiz. Le geste latéral, lui, TOURNE UNE PAGE — et une page de lecture ne
   * devient pas un questionnaire parce qu'on a glissé le pouce. Qui feuillette
   * explore ; il n'a rien demandé qu'on l'interroge.
   *
   * ⚠️ `null` aux deux bouts, et le geste ne fait alors RIEN : pas de rebond,
   * pas de message. Un cul-de-sac silencieux se comprend tout seul, un
   * avertissement pour un geste qu'on n'a pas voulu faire s'apprend par cœur.
   */
  precedent: string | null
  suivant: string | null
  exercice: { slug: string; titre: string } | null
}

export const leconDe = cache(
  async (userId: string, moduleId: string, lessonId: string): Promise<LeconComplete | null> => {
    const mod = await moduleDe(userId, moduleId)
    if (!mod) return null

    const l = await db.lmsLesson.findFirst({
      where: { id: lessonId, moduleId, published: true, kind: 'LESSON' },
      select: { id: true, title: true, intro: true, content: true },
    })
    if (!l) return null

    const rang = mod.lecons.findIndex((x) => x.id === l.id)
    const suivante = mod.lecons[rang + 1]

    return {
      id: l.id,
      numero: rang + 1,
      surCombien: mod.lecons.length,
      titre: sansLeNumero(l.title),
      intro: l.intro,
      blocs: enBlocs(l.content),
      lue: mod.lecons[rang]?.etat === 'lue',
      moduleId: mod.id,
      moduleNumero: mod.numero,
      moduleTitre: mod.titre,
      suite: suivante
        ? { id: suivante.id, eyebrow: `Leçon ${suivante.numero}`, titre: suivante.titre }
        : mod.quiz
          ? { id: mod.quiz.id, eyebrow: 'Pour vérifier', titre: mod.quiz.titre }
          : null,
      // ⚠️ `rang - 1` vaut -1 sur la première leçon, et `[-1]` rend
      // `undefined` : c'est le `?? null` qui en fait un bout de chaîne, pas un
      // test sur le rang. Un `if (rang > 0)` dirait la même chose en laissant
      // croire qu'il protège d'autre chose.
      precedent: mod.lecons[rang - 1]?.id ?? null,
      suivant: suivante?.id ?? null,
      exercice: mod.exercice,
    }
  },
)

/**
 * L'AUDIO D'UNE LECON, s'il existe.
 *
 * Rend les voix disponibles, leur duree, et l'empreinte du texte source.
 * L'empreinte part dans l'URL : un navigateur qui garde l'ancien fichier en
 * cache ne peut donc pas servir l'audio d'un texte qui a change.
 *
 * Une lecon sans audio rend `null`, et l'ecran n'affiche simplement pas la
 * barre. C'est ce qui permet de deployer lecon par lecon sans condition
 * ailleurs dans le code.
 */
/**
 * ── 🔴 TOUT L'AUDIO D'UN MODULE, EN UNE REQUÊTE ────────────────────────────
 *
 * Patrice, le 20 novembre 2026 : *« sur le lecteur en arrière-plan je ne peux
 * pas passer à la leçon suivante ou précédente »*. Le lecteur ne connaissait
 * que la leçon en cours et l'ADRESSE de ses voisines — assez pour naviguer,
 * pas pour CHANGER DE PISTE sans quitter l'écran où l'on travaille.
 *
 * 🧭 LE LECTEUR ÉCOUTE UN MODULE, PAS UNE LEÇON. C'est déjà vrai de
 * l'enchaînement, qui parcourt le module et s'arrête au bout ; le rendre vrai
 * du modèle supprime trois questions d'un coup — passer à la suivante, revenir
 * à la précédente, et enchaîner **sans faire bouger la page** quand on est
 * ailleurs dans l'app.
 *
 * ⚠️ UNE SEULE REQUÊTE POUR LES HUIT LEÇONS, et pas huit appels à `audioDe` :
 * la page d'écoute s'en sert à chaque ouverture, et un aller-retour par leçon
 * se paierait sur la première image de l'écran.
 */
export async function audioDuModule(moduleId: string) {
  try {
    const lignes = await db.leconAudio.findMany({
      where: { lesson: { moduleId } },
      orderBy: { voix: 'asc' },
      select: { lessonId: true, voix: true, secondes: true, empreinte: true },
    })
    const par = new Map<string, { voix: ('dorian' | 'solene')[]; secondes: Record<string, number>; empreinte: string }>()
    for (const l of lignes) {
      const e = par.get(l.lessonId) ?? { voix: [], secondes: {}, empreinte: l.empreinte }
      e.voix.push(l.voix as 'dorian' | 'solene')
      e.secondes[l.voix] = l.secondes
      par.set(l.lessonId, e)
    }
    return par
  } catch {
    // Une panne sur l'audio ne doit pas empêcher de LIRE la leçon.
    return new Map<string, { voix: ('dorian' | 'solene')[]; secondes: Record<string, number>; empreinte: string }>()
  }
}

export async function audioDe(lessonId: string) {
  try {
    const lignes = await db.leconAudio.findMany({
      where: { lessonId },
      orderBy: { voix: 'asc' },
      select: { voix: true, secondes: true, empreinte: true },
    })
    if (!lignes.length) return null
    return {
      voix: lignes.map((l) => l.voix) as ('dorian' | 'solene')[],
      secondes: Object.fromEntries(lignes.map((l) => [l.voix, l.secondes])),
      empreinte: lignes[0].empreinte,
    }
  } catch {
    // Une panne sur l'audio ne doit pas empecher de LIRE la lecon.
    return null
  }
}

/**
 * ── 🔴 LA LEÇON VUE PAR QUELQU'UN QUI N'A PAS DE COMPTE ────────────────────
 *
 * Patrice, le 23 novembre 2026 : partager une leçon à une personne extérieure,
 * qui reçoit **la page audio ET le texte**, sans connexion — et qui doit
 * s'inscrire pour avoir le reste. Le but assumé est le référencement Google.
 *
 * 🧭 ELLE NE PEUT PAS RÉUTILISER `leconDe`, qui exige un `userId` pour
 * calculer la progression. Un visiteur n'en a pas, et lui en inventer un
 * serait pire que d'écrire ces quinze lignes : la progression de personne
 * n'existe pas.
 *
 * ── 🔴 ON RÉSOUT PAR LE RANG, PAS PAR L'IDENTIFIANT ────────────────────────
 *
 * Ni `LmsModule` ni `LmsLesson` n'ont de slug, et leur `position` commence à
 * ZÉRO alors que les titres disent « Module 1 ». On résout donc sur le RANG
 * DANS LA LISTE PUBLIÉE — exactement comme l'app calcule « Leçon 2 de 6 » —
 * de sorte que l'adresse dise le même nombre que l'écran.
 *
 * 🧭 ET LE SLUG DU TITRE N'EST QUE DÉCORATIF, comme partout sur le web : le
 * nombre résout, le texte habille. Un titre renommé ne casse donc aucune
 * adresse déjà partagée — ce qui compte quand elles vivent chez Google et
 * dans les conversations des gens.
 */
export type LeconPublique = {
  id: string
  numero: number
  surCombien: number
  titre: string
  intro: string | null
  resume: string | null
  blocs: Bloc[]
  moduleNumero: number
  moduleTitre: string
  moduleDescription: string | null
  voix: string[]
}

export const leconPubliqueDe = cache(
  async (nModule: number, nLecon: number): Promise<LeconPublique | null> => {
    if (!Number.isInteger(nModule) || !Number.isInteger(nLecon)) return null
    if (nModule < 1 || nLecon < 1) return null

    const modules = await db.lmsModule.findMany({
      where: { published: true },
      orderBy: { position: 'asc' },
      select: { id: true, title: true, description: true },
    })
    const mod = modules[nModule - 1]
    if (!mod) return null

    /**
     * ⚠️ `kind: 'LESSON'` : un module porte aussi son quiz, et le quiz n'a ni
     * texte ni audio. L'inclure décalerait tous les rangs d'une leçon.
     */
    const lecons = await db.lmsLesson.findMany({
      where: { moduleId: mod.id, published: true, kind: 'LESSON' },
      orderBy: { position: 'asc' },
      select: { id: true, title: true, intro: true, summary: true, content: true },
    })
    const l = lecons[nLecon - 1]
    if (!l) return null

    const audios = await db.leconAudio.findMany({
      where: { lessonId: l.id },
      orderBy: { voix: 'asc' },
      select: { voix: true },
    })

    return {
      id: l.id,
      numero: nLecon,
      surCombien: lecons.length,
      titre: sansLeNumero(l.title),
      intro: l.intro,
      resume: l.summary,
      blocs: enBlocs(l.content),
      moduleNumero: nModule,
      moduleTitre: sansLeNumero(mod.title),
      moduleDescription: mod.description,
      voix: audios.map((a) => a.voix),
    }
  },
)

/**
 * ── 🔴 TOUTE LA FORMATION, VUE PUBLIQUE — LE 1ᵉʳ SERVICE PLATEFORME ─────────
 *
 * La STRUCTURE (modules → leçons), telle qu'une app cliente la consomme : RN
 * d'abord, mais le contrat vaut pour un embed, un partenaire, un 2ᵉ produit.
 * Du CONTENU, pas de l'UI, et SANS état utilisateur — la progression se lit
 * ailleurs, derrière l'auth. C'est cette séparation qui la rend réutilisable.
 *
 * 🔴 PUBLIÉ UNIQUEMENT, RÉSOLU PAR RANG — le même contrat que `leconPubliqueDe`
 * et l'audio public : aucun identifiant de base exposé, `numero` = rang dans la
 * liste publiée, les `kind: 'QUIZ'` hors du compte des leçons. Rendre un id
 * ouvrirait les 71 leçons d'un coup (cf. la route audio).
 *
 * ⚠️ L'URL audio pointe sur l'endpoint PUBLIC existant, en RELATIF : on ne grave
 * pas `v2.atline.ai` ici (l'adresse suit la bascule de domaine), le client
 * préfixe sa base. Durée en minutes depuis la voix `dorian`, comme `moduleDe`.
 */
export type LeconPubliqueBreve = {
  numero: number
  titre: string
  intro: string | null
  resume: string | null
  minutes: number
  voix: string[]
  /** voix → URL publique de l'audio (relative ; le client préfixe sa base). */
  audio: Record<string, string>
}
export type ModulePublic = {
  numero: number
  titre: string
  /** Le thème COURT du module = le `label` de la compétence (« Le pourquoi »…),
   *  distinct du `titre` long. C'est lui que le parcours affiche. null si absent. */
  theme: string | null
  description: string | null
  minutes: number
  /** URL RELATIVE de la couverture (portrait) — le client préfixe sa base. */
  cover: string
  /** URL RELATIVE de la SCÈNE PAYSAGE (bandeau large du parcours) — idem. */
  scene: string
  /** La carte mentale du module (perspectives → points), ou null si absente/invalide. */
  carteMentale: CarteMentale | null
  lecons: LeconPubliqueBreve[]
}

export const formationPublique = cache(async (): Promise<ModulePublic[]> => {
  const modules = await db.lmsModule.findMany({
    where: { published: true },
    orderBy: { position: 'asc' },
    select: {
      id: true,
      title: true,
      description: true,
      carteMentale: true,
      // 🔴 Le thème court du module = le `label` de sa compétence (comme
      // `moduleDe`). C'est le titre que le parcours RN affiche dans le bandeau.
      competence: { select: { label: true } },
      lessons: {
        // ⚠️ `kind: 'LESSON'` : le quiz d'un module n'a ni texte ni audio ;
        // l'inclure décalerait tous les rangs de leçon.
        where: { published: true, kind: 'LESSON' },
        orderBy: { position: 'asc' },
        select: { id: true, title: true, intro: true, summary: true },
      },
    },
  })

  // ⚠️ TOUT L'AUDIO EN UNE REQUÊTE, pas un appel par leçon (71 sinon).
  const idsLecons = modules.flatMap((m) => m.lessons.map((l) => l.id))
  const audios = idsLecons.length
    ? await db.leconAudio.findMany({
        where: { lessonId: { in: idsLecons } },
        select: { lessonId: true, voix: true, secondes: true },
      })
    : []
  const parLecon = new Map<string, { voix: string[]; secondes: Record<string, number> }>()
  for (const a of audios) {
    const e = parLecon.get(a.lessonId) ?? { voix: [], secondes: {} }
    e.voix.push(a.voix)
    e.secondes[a.voix] = a.secondes
    parLecon.set(a.lessonId, e)
  }

  return modules.map((m, iM) => {
    const nModule = iM + 1
    const lecons: LeconPubliqueBreve[] = m.lessons.map((l, iL) => {
      const nLecon = iL + 1
      const au = parLecon.get(l.id)
      const voix = au?.voix ?? []
      // 🔴 `0` = pas d'audio, et rien d'autre (même règle que `minutesDe`).
      const sec = au ? (au.secondes['dorian'] ?? (voix[0] ? au.secondes[voix[0]] : undefined)) : undefined
      const minutes = sec ? Math.max(1, Math.round(sec / 60)) : 0
      const audio: Record<string, string> = {}
      for (const v of voix) audio[v] = `/api/public/audio/${nModule}/${nLecon}/${v}`
      return {
        numero: nLecon,
        titre: sansLeNumero(l.title),
        intro: l.intro,
        resume: l.summary,
        minutes,
        voix,
        audio,
      }
    })
    return {
      numero: nModule,
      titre: sansLeNumero(m.title),
      theme: m.competence?.label ?? null,
      description: m.description,
      minutes: lecons.reduce((n, l) => n + l.minutes, 0),
      cover: couvertureModule(nModule),
      scene: scenePaysage(nModule),
      // ⚠️ `enCarte` rejette ce qui ne tient pas debout (perspective sans titre
      // ou sans point) → `null`, et l'écran n'affiche alors pas la carte.
      carteMentale: enCarte(m.carteMentale),
      lecons,
    }
  })
})

/**
 * Le nombre de tête d'un segment d'adresse — `2-le-pourquoi` rend 2.
 * ⚠️ Rend `null` plutôt que `NaN` : un `NaN` passé à une comparaison est
 * toujours faux, donc il produirait un 404 muet au lieu d'une adresse refusée.
 */
export function rangDuSegment(segment: string): number | null {
  const n = /^(\d+)(?:-|$)/.exec(segment)
  return n ? Number(n[1]) : null
}

/**
 * Le slug d'un titre, pour habiller l'adresse. Il ne sert JAMAIS à résoudre.
 */
export function slug(titre: string): string {
  return titre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/**
 * L'ADRESSE PUBLIQUE D'UNE LEÇON — celle qu'on envoie à quelqu'un.
 *
 * 🧭 ELLE S'ÉCRIT ICI, À CÔTÉ DE CELLE QUI LA RÉSOUT. `leconPubliqueDe` lit
 * `/lecon/<nModule>-…/<nLecon>-…`, cette fonction l'écrit : les deux
 * partagent le même fichier, donc la lecture et l'écriture ne peuvent pas
 * diverger. Composée dans le navigateur, au moment de partager, elle aurait
 * été une seconde vérité — et la fausse serait partie chez les gens.
 *
 * 🔴 ELLE NE PORTE AUCUN PARAMÈTRE, ET C'EST DÉFINITIF. C'est l'adresse
 * CANONIQUE : celle que Google doit voir en un seul exemplaire. Y coller
 * l'expéditeur publierait le même texte autant de fois qu'il a été partagé,
 * et aucune des copies ne se classerait. Pour le lien qui part chez les
 * gens, voir `lienPartageLecon` juste en dessous.
 */
export function lienPublicLecon(l: {
  moduleNumero: number
  moduleTitre: string
  numero: number
  titre: string
}): string {
  return `/lecon/${l.moduleNumero}-${slug(l.moduleTitre)}/${l.numero}-${slug(l.titre)}`
}

/**
 * LA MÊME ADRESSE, MAIS QUI DIT QUI L'A ENVOYÉE.
 *
 * ── 🔴 `ref`, PARCE QUE C'EST LE MOT QUI EST DÉJÀ EN LIGNE (23 nov. 2026) ──
 *
 * J'avais écrit `?de=` la veille. V1 nomme cette notion `ref` depuis le
 * 28 juin — dans l'adresse (`/auth?ref=`) et dans le cookie (`atline_ref`),
 * lus par la route d'inscription et par l'attribution.
 *
 * 🧭 DEUX NOMS POUR UNE SEULE CHOSE, C'EST DEUX VÉRITÉS. Le jour où V2 prend
 * `app.atline.ai`, la route d'inscription portée de V1 chercherait `ref` et
 * ne trouverait que `de` : les parrainages seraient perdus **sans une seule
 * erreur**, l'inscription marchant parfaitement. On parle la langue qui
 * tourne déjà, on ne lui en ajoute pas une deuxième.
 */
export function lienPartageLecon(
  l: { moduleNumero: number; moduleTitre: string; numero: number; titre: string },
  code: string | null,
): string {
  const adresse = lienPublicLecon(l)
  return code ? `${adresse}?ref=${encodeURIComponent(code)}` : adresse
}
