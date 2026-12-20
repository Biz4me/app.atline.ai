import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { lienConnexion } from "@/lib/upload-post"

/**
 * LIEN DE CONNEXION WHITELABEL (a la marque Atline).
 *
 * GET — cree le profil Upload-Post du distributeur si besoin, puis renvoie une
 * `url` de page hebergee (floquee Atline, 48h) qu'il ouvre pour brancher ses
 * reseaux en OAuth. Le mobile l'ouvre dans un onglet systeme et revient.
 * 🔴 `?nature=offre|partenaire` cible le profil concerne (chacun a son jeu de
 * comptes). Defaut `offre` = profil historique → les appels existants ne changent pas.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const n = new URL(req.url).searchParams.get("nature")
  const nature = n === "partenaire" ? "partenaire" : n === "perso" ? "perso" : "offre"
  try {
    const url = await lienConnexion(userId, nature)
    return NextResponse.json({ url })
  } catch {
    return NextResponse.json({ error: "Lien de connexion indisponible." }, { status: 502 })
  }
}
