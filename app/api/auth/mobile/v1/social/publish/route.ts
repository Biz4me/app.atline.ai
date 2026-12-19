import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { publierTexte } from "@/lib/upload-post"

/**
 * PUBLIER UN POST (phase de test : TEXTE seul).
 *
 * POST { texte, plateformes[] } — publie sur les reseaux choisis via le profil
 * Upload-Post du distributeur. Renvoie le resultat PAR reseau (success + url)
 * et le quota. Le texte seul exclut IG/TikTok/YouTube cote Upload-Post.
 */
export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = (await req.json().catch(() => null)) as { texte?: string; plateformes?: unknown } | null
  const texte = typeof body?.texte === "string" ? body.texte.trim() : ""
  const plateformes = Array.isArray(body?.plateformes)
    ? body.plateformes.filter((p): p is string => typeof p === "string")
    : []

  if (!texte) return NextResponse.json({ error: "Le texte est vide." }, { status: 400 })
  if (plateformes.length === 0) return NextResponse.json({ error: "Choisis au moins un réseau." }, { status: 400 })

  try {
    const r = await publierTexte(userId, texte, plateformes)
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Publication impossible pour le moment." }, { status: 502 })
  }
}
