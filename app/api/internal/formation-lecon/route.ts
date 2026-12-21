import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { enBlocs, sansLeNumero, type Bloc } from "@/lib/module"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Endpoint INTERNE — la LEÇON ENTIÈRE pour le cerveau du coach (RAG, étape 2).
 *
 * 🔴 POURQUOI. Le RAG ne sert que des fragments épars (~6 à 8 de ~512 jetons),
 * soit ~3 % de la formation. Quand une leçon EST le sujet, le coach doit
 * l'avoir ENTIÈRE et DANS L'ORDRE, pas en miettes. Qdrant TROUVE la leçon
 * (recherche sémantique), cet endpoint la SERT (texte complet, ordonné).
 *
 * 🧭 ON RÉUTILISE `enBlocs` — le même aplatissement que la liseuse, emojis
 * retirés compris — pour qu'il n'existe JAMAIS deux façons de rendre une leçon
 * en texte. Lecture seule : aucune migration, aucune écriture.
 */

/** Les blocs d'une leçon mis bout à bout en texte lisible pour le modèle. */
function blocsEnTexte(blocs: Bloc[]): string {
  const lignes: string[] = []
  for (const b of blocs) {
    const texte = b.morceaux
      .map((m) => m.texte)
      .join("")
      .trim()
    if (!texte) continue
    lignes.push(b.genre === "puce" ? `- ${texte}` : texte)
  }
  return lignes.join("\n")
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-internal-secret")
  if (!process.env.INTERNAL_API_SECRET || secret !== process.env.INTERNAL_API_SECRET) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 })
  }

  const body = await req.json().catch(() => null)
  const lessonId = typeof body?.lessonId === "string" ? body.lessonId.trim() : ""
  if (!lessonId) return NextResponse.json({ error: "lessonId requis" }, { status: 400 })

  // 🔴 PUBLIÉ UNIQUEMENT (leçon ET module), et `kind:'LESSON'` : on ne sert
  // jamais un brouillon ni un quiz — même garde que formation-search.
  const l = await db.lmsLesson.findFirst({
    where: { id: lessonId, published: true, kind: "LESSON", module: { published: true } },
    select: {
      title: true,
      intro: true,
      summary: true,
      content: true,
      moduleId: true,
      module: { select: { title: true } },
    },
  })
  if (!l) return NextResponse.json({ error: "introuvable" }, { status: 404 })

  // Le NUMÉRO affiché du module = son RANG dans les modules publiés (la
  // `position` en base commence à 0). Même règle que formation-search et la
  // liseuse : renvoyer un autre numéro que celui de l'écran serait pire que rien.
  const modules = await db.lmsModule.findMany({
    where: { published: true },
    orderBy: { position: "asc" },
    select: { id: true },
  })
  const rang = modules.findIndex((m) => m.id === l.moduleId)

  return NextResponse.json({
    moduleNumero: rang >= 0 ? rang + 1 : null,
    moduleTitre: sansLeNumero(l.module?.title ?? ""),
    lessonTitre: sansLeNumero(l.title),
    intro: l.intro,
    resume: l.summary,
    texte: blocsEnTexte(enBlocs(l.content)),
  })
}
