import { userIdFromBearer } from '@/lib/auth-mobile'

/**
 * 👍 / 👎 SUR UNE RÉPONSE DU COACH, DEPUIS LE MOBILE — surface Bearer, DANS V1.
 *
 * 🔴 Rapatriée de V2 le 11 déc 2026 (suppression de V2). La vraie écriture vit
 * ici même (`/api/atlas/feedback`, colonne `AtlasMessage.feedback`). On ne fait
 * qu'AUTHENTIFIER (le Bearer dit QUI) puis transmettre avec le secret interne à
 * l'aval local (`127.0.0.1:3050` = V1). Même modèle que `coach/chat`.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const APP_URL = process.env.APP_URL || 'http://127.0.0.1:3050'

export async function POST(requete: Request) {
  const userId = await userIdFromBearer(requete)
  if (!userId) {
    return Response.json({ erreur: 'Non authentifie' }, { status: 401 })
  }

  const secret = process.env.INTERNAL_API_SECRET
  if (!secret) {
    return Response.json({ erreur: 'INTERNAL_API_SECRET absent : impossible d’atteindre le coach.' }, { status: 500 })
  }

  let corps: Record<string, unknown>
  try {
    corps = await requete.json()
  } catch {
    return Response.json({ erreur: 'corps illisible' }, { status: 400 })
  }

  const messageId = String(corps.messageId ?? '')
  if (!messageId) {
    return Response.json({ erreur: 'messageId requis' }, { status: 400 })
  }
  // 1 = 👍, -1 = 👎, tout le reste = retrait de l'avis.
  const value = corps.value === 1 ? 1 : corps.value === -1 ? -1 : 0

  let amont: Response
  try {
    amont = await fetch(`${APP_URL}/api/atlas/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify({ messageId, value, userId }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (e) {
    return Response.json({ erreur: `Le coach est injoignable : ${(e as Error).message}` }, { status: 502 })
  }

  const data = await amont.json().catch(() => ({}))
  return Response.json(data, { status: amont.status })
}
