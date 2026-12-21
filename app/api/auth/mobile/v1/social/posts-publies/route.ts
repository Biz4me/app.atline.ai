import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { natureDepuisParam, postsPublies } from "@/lib/upload-post"

/** Publications publiées (60 j) avec leur platform_post_id — pour l'onglet Commentaires. */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const nature = natureDepuisParam(new URL(req.url).searchParams.get("nature"))
  try {
    return NextResponse.json({ publications: await postsPublies(userId, nature) })
  } catch {
    return NextResponse.json({ error: "Publications indisponibles." }, { status: 502 })
  }
}
