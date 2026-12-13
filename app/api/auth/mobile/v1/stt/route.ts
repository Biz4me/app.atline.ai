import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"

/**
 * DICTÉE MOBILE → TEXTE.
 *
 * 🔴 JUMEAU BEARER DU PROXY WEB (`app/api/stt/route.ts`). Même aval : NOTRE STT
 * (Deepgram Nova-3) dans le service d'IA, à `ATLAS_URL/api/stt/transcribe`. La
 * SEULE différence avec le web, c'est l'identité : le web lit la session
 * (`getToken`), le mobile n'en a pas et présente un `Authorization: Bearer
 * <access>` — frappé du même `NEXTAUTH_SECRET` que le cookie web. On exige
 * l'identité car Deepgram COÛTE.
 *
 * ⚠️ ON PROXIE, ON NE PARLE PAS À DEEPGRAM DIRECTEMENT : la clé vit dans le
 * service et n'a aucune raison d'entrer dans cette application. Le clip audio
 * (m4a de l'app) passe en octets bruts, tel quel, le content-type avec lui.
 *
 * C'est le repli « prerecorded » (tout l'audio en un envoi). Le streaming temps
 * réel (WebSocket, comme le web) viendra ensuite.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ATLAS_URL = process.env.ATLAS_URL || "http://127.0.0.1:8100"

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const audio = await req.arrayBuffer()
  if (!audio.byteLength) return NextResponse.json({ error: "audio vide" }, { status: 400 })
  const contentType = req.headers.get("content-type") || "audio/m4a"

  try {
    const resp = await fetch(`${ATLAS_URL}/api/stt/transcribe`, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: audio,
    })
    if (!resp.ok) return NextResponse.json({ error: "transcription indisponible" }, { status: 502 })
    const d = await resp.json().catch(() => ({}))
    return NextResponse.json({ text: typeof d.text === "string" ? d.text : "" })
  } catch {
    return NextResponse.json({ error: "transcription indisponible" }, { status: 502 })
  }
}
