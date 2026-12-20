import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { lienOAuthReseau, type NatureProfil } from "@/lib/upload-post"

/**
 * CONNEXION EN UN SEUL PAS à UN réseau (Connect API Upload-Post).
 *
 * GET `?nature=perso|offre|partenaire&platform=instagram` — renvoie une `url`
 * d'autorisation OAuth DU réseau choisi, pour que le mobile arrive DIRECTEMENT sur
 * la page du réseau (plus de page de choix intermédiaire). Lien valable 15 min.
 * 🔴 `nature` cible l'espace concerné (chacun a son jeu de comptes). Authentifié
 * au Bearer ; la clé Upload-Post reste côté serveur.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const sp = new URL(req.url).searchParams
  const n = sp.get("nature")
  const nature: NatureProfil = n === "partenaire" ? "partenaire" : n === "perso" ? "perso" : "offre"
  const platform = (sp.get("platform") ?? "").trim()
  if (!platform) return NextResponse.json({ error: "Réseau manquant." }, { status: 400 })
  try {
    const url = await lienOAuthReseau(userId, nature, platform)
    return NextResponse.json({ url })
  } catch {
    return NextResponse.json({ error: "Connexion au réseau indisponible." }, { status: 502 })
  }
}
