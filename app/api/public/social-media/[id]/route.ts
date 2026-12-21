import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { readUpload, mimeFor } from "@/lib/storage"

/**
 * Sert l'image d'une publication gardée au moment où on l'a publiée (voir
 * `SocialMediaStore`). Contenu DÉJÀ PUBLIC (le post est publié sur le réseau) et
 * `id` non devinable (cuid) → route publique, pas d'auth. Sert à l'« Aperçu » mobile.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const rec = await db.socialMediaStore.findUnique({ where: { id }, select: { mediaPath: true, format: true } })
  if (!rec) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const buf = await readUpload(rec.mediaPath)
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": mimeFor(rec.format),
        "Cache-Control": "public, max-age=86400",
      },
    })
  } catch {
    return NextResponse.json({ error: "File missing" }, { status: 404 })
  }
}
