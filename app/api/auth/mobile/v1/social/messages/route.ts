import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { conversationsDM, envoyerDM, natureDepuisParam } from "@/lib/upload-post"

/**
 * MESSAGES (DMs) — fusion des réseaux connectés qui gèrent les DMs.
 * GET — liste les conversations (messages récents embarqués).
 * POST { platform, recipientId, message } — envoie un DM.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const nature = natureDepuisParam(new URL(req.url).searchParams.get("nature"))
  try {
    return NextResponse.json(await conversationsDM(userId, nature))
  } catch {
    return NextResponse.json({ error: "Messages indisponibles." }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { platform?: string; recipientId?: string; message?: string; nature?: string } | null
  const platform = typeof body?.platform === "string" ? body.platform : ""
  const recipientId = typeof body?.recipientId === "string" ? body.recipientId : ""
  const message = typeof body?.message === "string" ? body.message.trim() : ""
  const nature = natureDepuisParam(body?.nature)
  if (!platform || !recipientId) return NextResponse.json({ error: "platform et recipientId requis." }, { status: 400 })
  if (!message) return NextResponse.json({ error: "Le message est vide." }, { status: 400 })
  try {
    const ok = await envoyerDM(userId, platform, recipientId, message, nature)
    if (!ok) return NextResponse.json({ error: "Envoi impossible." }, { status: 502 })
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Envoi impossible." }, { status: 502 })
  }
}
