import { cache } from 'react'
import { db } from './db'
import { moduleDe, sansLeMotQuiz, sansLeNumero } from './module'

/**
 * UN QUIZ.
 *
 * Les bonnes réponses partent vers le navigateur, et c'est assumé : la
 * maquette montre l'explication IMMÉDIATEMENT après chaque réponse, et
 * c'est elle qui fait apprendre, pas la note. Un aller-retour serveur par
 * question casserait ce rythme pour protéger un score que personne n'a
 * intérêt à truquer : se tromper soi-même sur son propre point faible, ce
 * n'est pas tricher, c'est se priver.
 *
 * Trois formats existent en base : SINGLE, SCENARIO (une bonne réponse
 * parmi des options) et TRUEFALSE (un booléen). MULTI et ORDER sont déclarés
 * dans l'énumération mais n'ont aucune ligne : on les ignore plutôt que de
 * faire semblant de les gérer.
 */

export type Question = {
  id: string
  question: string
  options: string[]
  /** Indice de la bonne option. */
  bonne: number
  explication: string | null
}

export type QuizComplet = {
  id: string
  titre: string
  seuil: number
  moduleId: string
  moduleNumero: number
  moduleTitre: string
  competence: string | null
  questions: Question[]
  /** La meilleure tentative passée, pour ne pas faire comme si c'était la première. */
  meilleur: number | null
  valide: boolean
  /** La leçon à reprendre quand ça coince : celle qui n'est pas encore lue. */
  aReprendre: { id: string; numero: number; titre: string } | null
}

/** Les colonnes d'une question brute en base, telles que les deux résolveurs les lisent. */
type QuestionBrute = {
  id: string
  type: string
  question: string
  options: string[]
  correctAnswer: number | null
  correctBool: boolean | null
  lessonRef: string | null
}
/** `select` partagé par le résolveur authentifié et le résolveur public. */
const SELECT_QUESTION = {
  id: true,
  type: true,
  question: true,
  options: true,
  correctAnswer: true,
  correctBool: true,
  lessonRef: true,
} as const

/**
 * 🔴 LA NORMALISATION DES QUESTIONS — UNE SEULE SOURCE pour les deux résolveurs.
 * Les trois formats (SINGLE, SCENARIO, TRUEFALSE) se ramènent tous à « des
 * options + l'indice de la bonne ». Ce qui ne tient pas debout est rejeté.
 */
export function enQuestions(brut: QuestionBrute[]): Question[] {
  return brut
    .map((x): Question | null => {
      if (x.type === 'TRUEFALSE') {
        if (x.correctBool === null) return null
        const options = x.options.length >= 2 ? x.options : ['Vrai', 'Faux']
        // « Vrai » est la première option : correctBool vrai → indice 0.
        return { id: x.id, question: x.question, options, bonne: x.correctBool ? 0 : 1, explication: x.lessonRef }
      }
      if (x.correctAnswer === null || !x.options[x.correctAnswer]) return null
      return { id: x.id, question: x.question, options: x.options, bonne: x.correctAnswer, explication: x.lessonRef }
    })
    .filter((x): x is Question => x !== null)
}

export const quizDe = cache(
  async (userId: string, moduleId: string, lessonId: string): Promise<QuizComplet | null> => {
    const mod = await moduleDe(userId, moduleId)
    if (!mod || !mod.quiz || mod.quiz.id !== lessonId) return null

    const q = await db.lmsLesson.findFirst({
      where: { id: lessonId, moduleId, published: true, kind: 'QUIZ' },
      select: {
        id: true,
        title: true,
        passThreshold: true,
        questions: { orderBy: { position: 'asc' }, select: SELECT_QUESTION },
      },
    })
    if (!q) return null

    const questions = enQuestions(q.questions)

    return {
      id: q.id,
      titre: sansLeMotQuiz(sansLeNumero(q.title)),
      seuil: q.passThreshold ?? 80,
      moduleId: mod.id,
      moduleNumero: mod.numero,
      moduleTitre: mod.titre,
      competence: mod.competence,
      questions,
      meilleur: mod.quiz.meilleurScore,
      valide: mod.quiz.valide,
      aReprendre: mod.lecons.find((l) => l.etat === 'a-lire') ?? null,
    }
  },
)

/**
 * ── 🔴 LE QUIZ EN VUE PUBLIQUE — POUR LE CLIENT RN (auto-contrôle) ─────────
 *
 * Mêmes questions que le résolveur authentifié, mais SANS état utilisateur : ni
 * note, ni « réussi », ni leçon à reprendre — ça, c'est la progression (auth).
 * Les bonnes réponses partent dans le payload, comme en V2, et c'est assumé :
 * c'est un auto-contrôle formatif, personne n'a intérêt à se tromper soi-même.
 *
 * 🔴 RÉSOLU PAR RANG, comme `leconPubliqueDe` : `numero` du module, jamais un id.
 */
export type QuizPublic = {
  numero: number
  titre: string
  seuil: number
  questions: Question[]
}

export const quizPubliqueDe = cache(async (nModule: number): Promise<QuizPublic | null> => {
  if (!Number.isInteger(nModule) || nModule < 1) return null

  const modules = await db.lmsModule.findMany({
    where: { published: true },
    orderBy: { position: 'asc' },
    select: { id: true },
  })
  const mod = modules[nModule - 1]
  if (!mod) return null

  const q = await db.lmsLesson.findFirst({
    where: { moduleId: mod.id, published: true, kind: 'QUIZ' },
    select: { title: true, passThreshold: true, questions: { orderBy: { position: 'asc' }, select: SELECT_QUESTION } },
  })
  if (!q) return null

  const questions = enQuestions(q.questions)
  if (!questions.length) return null

  return {
    numero: nModule,
    titre: sansLeMotQuiz(sansLeNumero(q.title)),
    seuil: q.passThreshold ?? 80,
    questions,
  }
})
