import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { natureDepuisParam, postsPublies, normUrlPost } from "@/lib/upload-post"
import { db } from "@/lib/db"

/** Publications publiées (60 j) avec leur platform_post_id — pour l'onglet Commentaires.
 * On rattache à chaque post l'image GARDÉE à la publication (par URL normalisée), si on
 * l'a, pour l'« Aperçu ». La jointure est best-effort : son échec ne prive pas des posts. */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const nature = natureDepuisParam(new URL(req.url).searchParams.get("nature"))
  try {
    const publications = await postsPublies(userId, nature)
    try {
      const medias = await db.socialMediaStore.findMany({ where: { userId }, select: { id: true, postUrl: true } })
      if (medias.length) {
        const parUrl = new Map(medias.map((m) => [m.postUrl, m.id]))
        for (const p of publications) {
          const id = p.url ? parUrl.get(normUrlPost(p.url)) : undefined
          if (id) p.mediaUrl = `/api/public/social-media/${id}`
        }
      }
    } catch {
      /* best-effort : si la jointure média échoue, on sert les posts sans image */
    }
    return NextResponse.json({ publications })
  } catch {
    return NextResponse.json({ error: "Publications indisponibles." }, { status: 502 })
  }
}
