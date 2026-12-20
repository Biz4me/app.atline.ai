import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { deconnecterReseau, type NatureProfil } from "@/lib/upload-post"

/**
 * DÉCONNEXION D'UN réseau d'un espace (le « × »).
 *
 * POST { nature, platform } — retire CE réseau de l'espace (profil Upload-Post keyé
 * par nature) ; le profil et les autres réseaux ne sont pas touchés. Authentifié au
 * Bearer ; la clé Upload-Post reste côté serveur.
 */
export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { nature?: string; platform?: string } | null
  const nature: NatureProfil = body?.nature === "partenaire" ? "partenaire" : body?.nature === "perso" ? "perso" : "offre"
  const platform = (typeof body?.platform === "string" ? body.platform : "").trim()
  if (!platform) return NextResponse.json({ error: "Réseau manquant." }, { status: 400 })
  try {
    const ok = await deconnecterReseau(userId, nature, platform)
    return NextResponse.json({ ok })
  } catch {
    return NextResponse.json({ error: "Déconnexion impossible." }, { status: 502 })
  }
}
