import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { annulerProgramme, calendrier } from "@/lib/upload-post"

const JOUR = /^\d{4}-\d{2}-\d{2}$/

// Bornes du mois courant (UTC) par défaut si `from`/`to` absents.
function moisCourant(): { from: string; to: string } {
  const n = new Date()
  const from = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1))
  const to = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0))
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  return { from: iso(from), to: iso(to) }
}

/**
 * CALENDRIER DU LIEU CONTENU.
 *
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD — fusionne les posts PROGRAMMÉS et
 * l'HISTORIQUE (publiés/échecs) du profil sur la fenêtre, triés par date.
 * DELETE ?jobId=… — annule un post programmé.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const sp = new URL(req.url).searchParams
  const def = moisCourant()
  const from = JOUR.test(sp.get("from") ?? "") ? (sp.get("from") as string) : def.from
  const to = JOUR.test(sp.get("to") ?? "") ? (sp.get("to") as string) : def.to
  try {
    const r = await calendrier(userId, from, to)
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Calendrier indisponible." }, { status: 502 })
  }
}

export async function DELETE(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const jobId = new URL(req.url).searchParams.get("jobId")
  if (!jobId) return NextResponse.json({ error: "jobId manquant." }, { status: 400 })
  try {
    const ok = await annulerProgramme(jobId)
    if (!ok) return NextResponse.json({ error: "Annulation impossible." }, { status: 502 })
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Annulation impossible." }, { status: 502 })
  }
}
