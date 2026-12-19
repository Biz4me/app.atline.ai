import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { publicationsRecentes } from "@/lib/upload-post"

/**
 * PUBLICATIONS RECENTES AVEC METRIQUES (onglet « Publications » des stats).
 *
 * GET ?limit=&platform= — lecture du cache Upload-Post (pas de limite de debit).
 * Renvoie la liste des posts publies avec leurs metriques par reseau.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const sp = new URL(req.url).searchParams
  const limitBrut = Number(sp.get("limit"))
  const limit = Number.isFinite(limitBrut) && limitBrut > 0 ? limitBrut : 50
  const platform = sp.get("platform") || undefined
  try {
    const r = await publicationsRecentes(userId, limit, platform)
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Publications indisponibles." }, { status: 502 })
  }
}
