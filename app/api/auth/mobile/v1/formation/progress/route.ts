import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { progressionMobile, marquerLeconMobile } from "@/lib/mobile-progression"

/**
 * LA PROGRESSION DE LA FORMATION, POUR LE MOBILE.
 *
 * GET  — l'état de chaque leçon (fait / cours / neuf) + le % par module, PAR RANG.
 * POST — marque UNE leçon (par rang) : `etat` = "cours" (commencée) | "fait" (validée).
 *
 * 🔴 Jumeau Bearer de la route web `/api/formation/progress` : même base, même
 * table (`UserLessonProgress`). Toute la traduction rang ⇄ lessonId vit dans
 * `lib/mobile-progression.ts`, écrite une fois. Surface versionnée `/v1`.
 */

export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const modules = await progressionMobile(userId)
  return NextResponse.json({ modules })
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = (await req.json().catch(() => null)) as
    | { moduleNumero?: unknown; leconNumero?: unknown; etat?: unknown }
    | null
  const moduleNumero = Number(body?.moduleNumero)
  const leconNumero = Number(body?.leconNumero)
  const etat = body?.etat === "fait" ? "fait" : body?.etat === "cours" ? "cours" : null
  if (!Number.isInteger(moduleNumero) || !Number.isInteger(leconNumero) || moduleNumero < 1 || leconNumero < 1 || !etat) {
    return NextResponse.json({ error: "Requête incomplète (moduleNumero, leconNumero, etat)." }, { status: 400 })
  }

  const ok = await marquerLeconMobile(userId, moduleNumero, leconNumero, etat)
  if (!ok) return NextResponse.json({ error: "Leçon introuvable." }, { status: 404 })
  return NextResponse.json({ ok: true })
}
