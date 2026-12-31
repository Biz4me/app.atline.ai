import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { evenementsAVenirPourUser, creerEvenementPourUser } from "@/lib/evenements"

/**
 * LES ÉVÉNEMENTS COMMUNAUTAIRES DE LA SOCIÉTÉ, POUR LE MOBILE.
 *
 * GET  — les événements PUBLIÉS à venir de la société du distributeur (cloisonnement
 *        serveur par le slug de l'activité courante, cf. `lib/evenements.ts`).
 * POST — crée un événement (amorce de test pour ce démarrage ; publié d'emblée).
 *
 * Surface versionnée `/v1`. Authentifié au Bearer.
 */

export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const evenements = await evenementsAVenirPourUser(userId)
  return NextResponse.json({ evenements })
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = (await req.json().catch(() => null)) as {
    titre?: unknown
    debutIso?: unknown
    type?: unknown
    modalite?: unknown
    lieu?: unknown
    lien?: unknown
  } | null

  const titre = typeof body?.titre === "string" ? body.titre.trim() : ""
  const debutIso = typeof body?.debutIso === "string" ? body.debutIso : ""
  if (!titre || !debutIso || Number.isNaN(Date.parse(debutIso))) {
    return NextResponse.json({ error: "Titre et date de debut (ISO) attendus." }, { status: 400 })
  }

  const evenement = await creerEvenementPourUser(userId, {
    titre,
    debutIso,
    type: typeof body?.type === "string" ? body.type : undefined,
    modalite: typeof body?.modalite === "string" ? body.modalite : undefined,
    lieu: typeof body?.lieu === "string" ? body.lieu : undefined,
    lien: typeof body?.lien === "string" ? body.lien : undefined,
  })
  if (!evenement) return NextResponse.json({ error: "Aucune activite pour cet utilisateur." }, { status: 400 })
  return NextResponse.json({ evenement }, { status: 201 })
}
