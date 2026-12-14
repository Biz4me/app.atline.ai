import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { debriefAria } from "@/lib/aria-session"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

// Clôt la simulation : lance le VRAI débrief (service IA) sur le transcript déjà
// en base, écrit SimScore + fait monter UserCompetence (la jauge), et renvoie le
// bilan (score, points forts, axes, meilleure ligne, grille libellée). Idempotent.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const { id } = await ctx.params
  const r = await debriefAria(userId, id)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json(r.data)
}
