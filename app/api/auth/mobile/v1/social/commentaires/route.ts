import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { commentaires, natureDepuisParam, repondreCommentaire } from "@/lib/upload-post"

/**
 * COMMENTAIRES d'une publication.
 * GET ?platform=&postId= — liste les commentaires.
 * POST { platform, message, commentId?, postId? } — répond (commentId) ou commente (postId).
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const sp = new URL(req.url).searchParams
  const platform = sp.get("platform") ?? ""
  const postId = sp.get("postId") ?? ""
  const nature = natureDepuisParam(sp.get("nature"))
  if (!platform || !postId) return NextResponse.json({ error: "platform et postId requis." }, { status: 400 })
  try {
    return NextResponse.json({ commentaires: await commentaires(userId, platform, postId, nature) })
  } catch {
    return NextResponse.json({ error: "Commentaires indisponibles." }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as
    | { platform?: string; message?: string; commentId?: string; postId?: string; nature?: string }
    | null
  const platform = typeof body?.platform === "string" ? body.platform : ""
  const message = typeof body?.message === "string" ? body.message.trim() : ""
  const commentId = typeof body?.commentId === "string" ? body.commentId : undefined
  const postId = typeof body?.postId === "string" ? body.postId : undefined
  const nature = natureDepuisParam(body?.nature)
  if (!platform) return NextResponse.json({ error: "platform requis." }, { status: 400 })
  if (!message) return NextResponse.json({ error: "Le message est vide." }, { status: 400 })
  if (!commentId && !postId) return NextResponse.json({ error: "commentId ou postId requis." }, { status: 400 })
  try {
    const r = await repondreCommentaire(userId, platform, message, commentId, postId, nature)
    if (!r.success) return NextResponse.json({ error: "Envoi impossible." }, { status: 502 })
    return NextResponse.json(r)
  } catch {
    return NextResponse.json({ error: "Envoi impossible." }, { status: 502 })
  }
}
