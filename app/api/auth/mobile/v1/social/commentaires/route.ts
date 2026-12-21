import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { commentaires, masquerCommentaire, natureDepuisParam, repondreCommentaire, repondrePriveeCommentaire, supprimerCommentaire } from "@/lib/upload-post"

/**
 * COMMENTAIRES d'une publication.
 * GET ?platform=&postId=&commentId? — liste les commentaires (ou les RÉPONSES d'un commentaire si commentId).
 * POST { platform, postId?, commentId?, action?, message? } :
 *   - action "hide"/"unhide" → masque/réaffiche le commentaire (commentId requis)
 *   - action "delete"        → supprime le commentaire (commentId requis)
 *   - sinon                  → répond (commentId) ou commente (postId) avec message
 */
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const sp = new URL(req.url).searchParams
  const platform = sp.get("platform") ?? ""
  const postId = sp.get("postId") ?? ""
  const commentId = sp.get("commentId") ?? undefined
  const nature = natureDepuisParam(sp.get("nature"))
  if (!platform || !postId) return NextResponse.json({ error: "platform et postId requis." }, { status: 400 })
  try {
    return NextResponse.json({ commentaires: await commentaires(userId, platform, postId, nature, commentId) })
  } catch {
    return NextResponse.json({ error: "Commentaires indisponibles." }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as
    | { platform?: string; message?: string; commentId?: string; postId?: string; action?: string; nature?: string }
    | null
  const platform = typeof body?.platform === "string" ? body.platform : ""
  const commentId = typeof body?.commentId === "string" ? body.commentId : undefined
  const postId = typeof body?.postId === "string" ? body.postId : undefined
  const action = typeof body?.action === "string" ? body.action : ""
  const nature = natureDepuisParam(body?.nature)
  if (!platform) return NextResponse.json({ error: "platform requis." }, { status: 400 })

  // Modération : masquer / réafficher / supprimer (pas de message).
  if (action === "hide" || action === "unhide" || action === "delete") {
    if (!commentId) return NextResponse.json({ error: "commentId requis." }, { status: 400 })
    try {
      const ok =
        action === "delete"
          ? await supprimerCommentaire(userId, platform, commentId, nature, postId)
          : await masquerCommentaire(userId, platform, commentId, action === "hide", nature, postId)
      if (!ok) return NextResponse.json({ error: "Action impossible." }, { status: 502 })
      return NextResponse.json({ success: true })
    } catch {
      return NextResponse.json({ error: "Action impossible." }, { status: 502 })
    }
  }

  // Réponse PRIVÉE : un DM à l'auteur du commentaire (Instagram/Facebook), keyée par comment_id.
  if (action === "private-reply") {
    if (!commentId) return NextResponse.json({ error: "commentId requis." }, { status: 400 })
    const msg = typeof body?.message === "string" ? body.message.trim() : ""
    if (!msg) return NextResponse.json({ error: "Le message est vide." }, { status: 400 })
    try {
      const r = await repondrePriveeCommentaire(userId, platform, commentId, msg, nature)
      if (!r.success) return NextResponse.json({ error: r.raison ?? "Message privé impossible." }, { status: 502 })
      return NextResponse.json({ success: true })
    } catch {
      return NextResponse.json({ error: "Message privé impossible." }, { status: 502 })
    }
  }

  // Répondre / commenter.
  const message = typeof body?.message === "string" ? body.message.trim() : ""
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
