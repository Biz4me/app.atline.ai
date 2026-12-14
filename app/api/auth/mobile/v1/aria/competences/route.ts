import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { etatDesCompetences } from "@/lib/competences"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Où en est le distributeur, compétence par compétence (jumeau Bearer du fil Aria web).
// Trié plus faible d'abord ; `exercice` non nul = compétence qu'on peut déjà simuler.
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  try {
    return NextResponse.json({ competences: await etatDesCompetences(userId) })
  } catch {
    return NextResponse.json({ competences: [] })
  }
}
