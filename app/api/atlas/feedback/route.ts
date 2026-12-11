import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { db } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * 👍 / 👎 sur UNE réponse du coach.
 *
 * Même double-porte d'identité que `/api/atlas/chat` : session NextAuth (web) OU
 * secret interne + userId (mobile via le proxy V2, agent vocal). Le userId ne
 * vient JAMAIS du client sans le secret.
 *
 * Le signal est ÉCRIT dès maintenant (colonne `AtlasMessage.feedback`). Ce qui le
 * CONSOMME — mémoire vivante, vue admin — se branchera plus tard, sur un
 * historique déjà présent. Un pouce qui n'écrit nulle part serait une fausse
 * mesure.
 */
export async function POST(req: NextRequest) {
  let body: { messageId?: string; value?: number; userId?: string }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 })
  }

  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  let userId = token?.id as string | undefined
  if (!userId) {
    const attendu = process.env.INTERNAL_API_SECRET
    if (attendu && req.headers.get('x-internal-secret') === attendu && typeof body.userId === 'string' && body.userId) {
      userId = body.userId
    }
  }
  if (!userId) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })

  const messageId = typeof body.messageId === 'string' ? body.messageId : ''
  if (!messageId) return NextResponse.json({ error: 'messageId requis' }, { status: 400 })
  // 1 = 👍, -1 = 👎, toute autre valeur (dont 0) = retrait de l'avis (null).
  const value = body.value === 1 ? 1 : body.value === -1 ? -1 : null

  // Propriété : le message doit être une réponse du coach DANS une conversation
  // de cet utilisateur. Sinon on ne révèle rien et on refuse.
  const msg = await db.atlasMessage.findFirst({
    where: { id: messageId, role: 'ASSISTANT', conversation: { userId } },
    select: { id: true },
  })
  if (!msg) return NextResponse.json({ error: 'message introuvable' }, { status: 404 })

  await db.atlasMessage.update({ where: { id: messageId }, data: { feedback: value } })
  return NextResponse.json({ ok: true, feedback: value })
}
