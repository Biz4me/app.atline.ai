import { NextRequest, NextResponse } from "next/server"
import { getToken } from "next-auth/jwt"
import { budgetVoix, creerSessionVoix } from "@/lib/atlas-voix"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Jeton d'entrée pour l'écran où l'on PARLE à Atlas (web, cookie de session).
// Toute la logique (quota, scope société, dispatch de `atlas-coach`) vit dans
// `lib/atlas-voix.ts`, partagée avec la route mobile (Bearer) — une seule source.

// Le budget, SANS ouvrir de session : l'écran l'affiche au repos pour que
// l'utilisateur sache où il en est avant de parler.
export async function GET(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  const userId = token?.id as string | undefined
  if (!userId) return NextResponse.json({ error: "non authentifié" }, { status: 401 })
  return NextResponse.json(await budgetVoix(userId))
}

export async function POST(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  const userId = token?.id as string | undefined
  if (!userId) return NextResponse.json({ error: "non authentifié" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const session = await creerSessionVoix(userId, body?.voix)

  // 429 = les minutes du jour (ou de la semaine) sont faites. Ce n'est pas une
  // erreur, c'est la règle du jeu : on le dit clairement et on renvoie vers l'écrit.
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
