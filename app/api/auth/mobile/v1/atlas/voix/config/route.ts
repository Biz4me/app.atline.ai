import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { configVoix, setConfigVoix } from "@/lib/atlas-voix"
import { catalogueVoix } from "@/lib/voix-catalogue"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// LE RÉGLAGE DE LA VOIX DU COACH — jumeau Bearer de `/api/atlas/voix/config`.
// Même logique exactement ; seule l'identité change (Bearer au lieu du cookie).
//   GET   → { voix: les 25, config: le réglage actuel }
//   PATCH → applique le changement et renvoie le réglage résultant.

export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  return NextResponse.json({ voix: catalogueVoix(), config: await configVoix(userId) })
}

export async function PATCH(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  return NextResponse.json({ config: await setConfigVoix(userId, body) })
}
