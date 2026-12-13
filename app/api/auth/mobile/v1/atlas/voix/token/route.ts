import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { budgetVoix, creerSessionVoix } from "@/lib/atlas-voix"

/**
 * JETON VOIX ATLAS — jumeau Bearer de `/api/atlas/voix/token`.
 *
 * 🔴 Même logique exactement (quota semaine/jour, scope société, dispatch de
 * l'agent `atlas-coach`) : tout vient de `lib/atlas-voix.ts`. Seule différence
 * avec le web : l'identité vient du `Authorization: Bearer <access>`, pas du
 * cookie de session. L'agent LiveKit est le MÊME — il est piloté par l'userId
 * dans les métadonnées, donc rien à changer côté agent.
 *
 * GET = budget au repos · POST = ouvre une session (jeton LiveKit) ou 429.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  return NextResponse.json(await budgetVoix(userId))
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const session = await creerSessionVoix(userId, body?.voix)

  if (!session.ok) {
    return NextResponse.json(
      {
        error: "quota_atteint",
        message: session.message,
        resteSemaine: session.resteSemaine,
        doseSemaine: session.doseSemaine,
        doseJour: session.doseJour,
      },
      { status: 429 },
    )
  }
  return NextResponse.json({
    token: session.token,
    url: session.url,
    room: session.room,
    secondesRestantes: session.secondesRestantes,
    resteSemaine: session.resteSemaine,
    doseSemaine: session.doseSemaine,
    doseJour: session.doseJour,
  })
}
