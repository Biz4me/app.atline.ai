import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { tourAria } from "@/lib/aria-session"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

// Un tour de simulation écrite : proxy SSE du prospect (service IA) + sauvegarde
// du tour. Le mobile lit le flux comme le coach (expo/fetch).
export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : ""
  const message = typeof body.message === "string" ? body.message : ""

  const r = await tourAria(userId, sessionId, message)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
  return r.response
}
