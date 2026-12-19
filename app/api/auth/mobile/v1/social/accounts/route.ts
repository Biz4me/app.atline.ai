import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { comptesConnectes } from "@/lib/upload-post"

/**
 * LES RESEAUX SOCIAUX CONNECTES DU DISTRIBUTEUR (rail Upload-Post).
 *
 * GET — renvoie les reseaux que le distributeur a branches sur SON profil
 * Upload-Post (`atl_<userId>`). `profilExiste` = false tant qu'il n'a rien
 * connecte. Authentifie au Bearer ; la cle Upload-Post reste cote serveur.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  try {
    const { profilExiste, reseaux } = await comptesConnectes(userId)
    return NextResponse.json({ profilExiste, reseaux })
  } catch {
    return NextResponse.json({ error: "Rail social indisponible." }, { status: 502 })
  }
}
