import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { statsCompte } from "@/lib/upload-post"

/**
 * STATS DE COMPTE (vue d'ensemble du lieu Contenu).
 *
 * GET — analytics agregees des reseaux CONNECTES du distributeur (followers,
 * reach, vues, likes…), par reseau. `profilExiste` = false tant qu'il n'a rien
 * branche. Authentifie au Bearer ; la cle Upload-Post reste cote serveur.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  try {
    const r = await statsCompte(userId)
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Statistiques indisponibles." }, { status: 502 })
  }
}
