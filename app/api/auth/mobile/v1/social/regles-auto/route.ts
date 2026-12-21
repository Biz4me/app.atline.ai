import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { creerRegleAuto, natureDepuisParam, reglesAuto, supprimerRegleAuto } from "@/lib/upload-post"

/**
 * RÉPONSES AUTO (règles compte entier : un commentaire déclenche une réponse).
 * GET — règles actives + quota DM du jour.
 * POST { platform, keywords[], message } — crée une règle.
 * DELETE ?ruleId= — supprime une règle.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const nature = natureDepuisParam(new URL(req.url).searchParams.get("nature"))
  try {
    return NextResponse.json(await reglesAuto(userId, nature))
  } catch {
    return NextResponse.json({ error: "Règles indisponibles." }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { platform?: string; keywords?: unknown; message?: string; nature?: string } | null
  const platform = typeof body?.platform === "string" ? body.platform : ""
  const keywords = Array.isArray(body?.keywords) ? body.keywords.filter((k): k is string => typeof k === "string") : []
  const message = typeof body?.message === "string" ? body.message.trim() : ""
  const nature = natureDepuisParam(body?.nature)
  if (!platform) return NextResponse.json({ error: "platform requis." }, { status: 400 })
  if (!message) return NextResponse.json({ error: "Le message est vide." }, { status: 400 })
  try {
    const r = await creerRegleAuto(userId, platform, keywords, message, nature)
    if (!r.success) return NextResponse.json({ error: "Création impossible." }, { status: 502 })
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Création impossible." }, { status: 502 })
  }
}

export async function DELETE(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const ruleId = new URL(req.url).searchParams.get("ruleId")
  if (!ruleId) return NextResponse.json({ error: "ruleId manquant." }, { status: 400 })
  try {
    const ok = await supprimerRegleAuto(ruleId)
    if (!ok) return NextResponse.json({ error: "Suppression impossible." }, { status: 502 })
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Suppression impossible." }, { status: 502 })
  }
}
