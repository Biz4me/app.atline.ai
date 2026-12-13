import { NextResponse } from "next/server"
import { createHmac } from "crypto"
import { userIdFromBearer } from "@/lib/auth-mobile"

/**
 * TICKET WEBSOCKET STT (dictée streaming mobile).
 *
 * 🔴 JUMEAU BEARER de `app/api/stt/ticket/route.ts`. Même ticket HMAC court
 * `{uid, exp}` signé avec INTERNAL_API_SECRET, que le service vérifie à
 * l'ouverture de `/sttws/stream` (il ne regarde que le HMAC + l'expiration,
 * jamais l'émetteur). Seule différence avec le web : l'identité vient du
 * `Authorization: Bearer <access>`, pas du cookie de session.
 *
 * Le WebSocket lui-même est authentifié par CE ticket, pas par le Bearer (le
 * service est derrière Traefik, origine tierce). Aucun audio ne passe ici.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const secret = process.env.INTERNAL_API_SECRET
  if (!secret) return NextResponse.json({ error: "STT indisponible" }, { status: 503 })

  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + 120 }),
  ).toString("base64url")
  const sig = createHmac("sha256", secret).update(payload).digest("hex")
  return NextResponse.json({ ticket: `${payload}.${sig}` })
}
