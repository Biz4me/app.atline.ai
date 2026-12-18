import { NextRequest, NextResponse } from "next/server"
import { getToken } from "next-auth/jwt"
import { configVoix, setConfigVoix } from "@/lib/atlas-voix"
import { catalogueVoix } from "@/lib/voix-catalogue"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// LE RÉGLAGE DE LA VOIX DU COACH (web, cookie de session). Jumeau Bearer sous
// `/api/auth/mobile/v1/atlas/voix/config`. Toute la logique vit dans
// `lib/atlas-voix.ts` + `lib/voix-catalogue.ts` — une seule source.
//   GET   → { voix: les 25 du catalogue, config: le réglage actuel }
//   PATCH → applique un changement ({ genre?, voixHomme?, voixFemme? }) et
//           renvoie le réglage résultant. Pas de bouton Enregistrer côté client :
//           chaque choix PATCHe et s'applique aussitôt.

export async function GET(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  const userId = token?.id as string | undefined
  if (!userId) return NextResponse.json({ error: "non authentifié" }, { status: 401 })
  return NextResponse.json({ voix: catalogueVoix(), config: await configVoix(userId) })
}

export async function PATCH(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  const userId = token?.id as string | undefined
  if (!userId) return NextResponse.json({ error: "non authentifié" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  return NextResponse.json({ config: await setConfigVoix(userId, body) })
}
