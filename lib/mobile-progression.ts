import { db } from "@/lib/db"

/**
 * PROGRESSION DE LA FORMATION, POUR LE MOBILE.
 *
 * 🔴 PAR RANG, JAMAIS PAR ID DE BASE — exactement comme `formationPublique`
 * (lib/module.ts). Le mobile ne connaît la formation QUE par `numero` ; il n'a
 * aucun `lessonId`. La traduction rang ⇄ `lessonId` se fait donc ICI, côté
 * serveur, avec la MÊME requête que la route publique :
 *   · modules `published`, triés `position asc`      → numero = i + 1
 *   · leçons  `published, kind=LESSON`, `position asc` → numero = i + 1
 * Le quiz (kind=QUIZ) est EXCLU du comptage des leçons, sinon tous les rangs
 * décaleraient — même garde que `formationPublique`.
 *
 * Source d'état : `UserLessonProgress` (une ligne par leçon et par user) :
 *   · `done`    = leçon VALIDÉE (le « fait » du parcours) ;
 *   · `current` = leçon COMMENCÉE mais pas encore validée (le « en cours »).
 * L'étude est LIBRE : il n'y a pas de verrou, donc PLUSIEURS leçons peuvent être
 * « en cours » en même temps. Une leçon ni commencée ni faite = « neuf ».
 */

export type EtatLeconMobile = "fait" | "cours" | "neuf"
export type ModuleProgressionMobile = {
  numero: number
  /** Avancement validé du module, en % (leçons faites / total). */
  pct: number
  lecons: { numero: number; etat: EtatLeconMobile }[]
}

/** La liste ordonnée des leçons publiées, par module — l'ORDRE fait foi (rang). */
async function matriceLecons() {
  return db.lmsModule.findMany({
    where: { published: true },
    orderBy: { position: "asc" },
    select: {
      lessons: {
        where: { published: true, kind: "LESSON" },
        orderBy: { position: "asc" },
        select: { id: true },
      },
    },
  })
}

/** Lecture : l'état de chaque leçon + le % par module, PAR RANG, pour `userId`. */
export async function progressionMobile(userId: string): Promise<ModuleProgressionMobile[]> {
  const modules = await matriceLecons()
  const ids = modules.flatMap((m) => m.lessons.map((l) => l.id))
  const prog = ids.length
    ? await db.userLessonProgress.findMany({
        where: { userId, lessonId: { in: ids } },
        select: { lessonId: true, done: true, current: true },
      })
    : []
  const parId = new Map(prog.map((p) => [p.lessonId, p]))

  return modules.map((m, iM) => {
    let faites = 0
    const lecons = m.lessons.map((l, iL) => {
      const p = parId.get(l.id)
      // `done` prime sur `current` : une leçon validée s'affiche « fait » même si
      // elle a aussi été ré-ouverte depuis (current resté à true).
      const etat: EtatLeconMobile = p?.done ? "fait" : p?.current ? "cours" : "neuf"
      if (p?.done) faites++
      return { numero: iL + 1, etat }
    })
    const total = m.lessons.length
    return { numero: iM + 1, pct: total ? Math.round((faites / total) * 100) : 0, lecons }
  })
}

/**
 * Écriture d'UNE leçon (par rang) :
 *   · "cours" = COMMENCER (à l'ouverture de la liseuse) : pose `current`, sans
 *     jamais dé-valider une leçon déjà faite ;
 *   · "fait"  = VALIDER (fin du dialogue-résumé, étape B) : pose `done`.
 * Renvoie false si le rang ne pointe sur aucune leçon publiée.
 */
export async function marquerLeconMobile(
  userId: string,
  moduleNumero: number,
  leconNumero: number,
  etat: "cours" | "fait",
): Promise<boolean> {
  const modules = await matriceLecons()
  const lesson = modules[moduleNumero - 1]?.lessons[leconNumero - 1]
  if (!lesson) return false

  if (etat === "fait") {
    await db.userLessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId: lesson.id } },
      create: { userId, lessonId: lesson.id, done: true, current: false, completedAt: new Date() },
      update: { done: true, current: false, completedAt: new Date() },
    })
    return true
  }

  // "cours" : on ne touche PAS `done` (une leçon validée le reste).
  await db.userLessonProgress.upsert({
    where: { userId_lessonId: { userId, lessonId: lesson.id } },
    create: { userId, lessonId: lesson.id, done: false, current: true },
    update: { current: true },
  })
  return true
}
