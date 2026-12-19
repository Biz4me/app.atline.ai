import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { audience } from "@/lib/upload-post"

/**
 * AUDIENCE / DEMOGRAPHIE (onglet « Audience » des stats).
 *
 * GET ?platform=tiktok — TikTok SEUL aujourd'hui cote Upload-Post. Un refus
 * connu (reseau non supporte, reauth) devient `disponible:false` + raison, pour
 * un etat vide honnete plutot qu'une erreur.
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const platform = new URL(req.url).searchParams.get("platform") || "tiktok"
  try {
    const r = await audience(userId, platform)
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Audience indisponible." }, { status: 502 })
  }
}
