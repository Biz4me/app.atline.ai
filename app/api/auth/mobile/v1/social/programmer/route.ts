import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { programmerTexte, type NatureProfil } from "@/lib/upload-post"

/**
 * PROGRAMMER UN POST (phase de test : TEXTE seul, comme la publication immédiate).
 *
 * POST { texte, plateformes[], dateIso, timezone?, nature? } — met le post en file
 * pour une date FUTURE (ISO-8601 ; UTC sauf `timezone` IANA) sur l'ESPACE vise
 * (`nature` : perso/offre/partenaire, defaut offre). Renvoie le `jobId`.
 */
export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = (await req.json().catch(() => null)) as
    | { texte?: string; plateformes?: unknown; dateIso?: string; timezone?: string; nature?: unknown }
    | null
  const texte = typeof body?.texte === "string" ? body.texte.trim() : ""
  const plateformes = Array.isArray(body?.plateformes) ? body.plateformes.filter((p): p is string => typeof p === "string") : []
  const dateIso = typeof body?.dateIso === "string" ? body.dateIso : ""
  const timezone = typeof body?.timezone === "string" ? body.timezone : undefined
  const nature: NatureProfil =
    body?.nature === "perso" || body?.nature === "partenaire" ? body.nature : "offre"

  if (!texte) return NextResponse.json({ error: "Le texte est vide." }, { status: 400 })
  if (plateformes.length === 0) return NextResponse.json({ error: "Choisis au moins un réseau." }, { status: 400 })
  if (!dateIso || new Date(dateIso).getTime() <= Date.now()) return NextResponse.json({ error: "Choisis une date future." }, { status: 400 })

  try {
    const r = await programmerTexte(userId, texte, plateformes, dateIso, timezone, nature)
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Programmation impossible pour le moment." }, { status: 502 })
  }
}
