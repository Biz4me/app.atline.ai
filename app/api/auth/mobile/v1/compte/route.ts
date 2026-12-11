import { userIdFromBearer } from '@/lib/auth-mobile'

/**
 * SUPPRESSION DE COMPTE, DEPUIS LE MOBILE — surface Bearer, DANS V1.
 *
 * 🔴 Rapatriée de V2 le 11 déc 2026 (suppression de V2). La vraie logique
 * (anonymisation du nœud, `lib/supprimer-compte.ts`) vit ici même, exposée par
 * `/api/internal/compte-supprimer`. On n'échange que l'identité (Bearer mobile)
 * contre le secret interne, vers l'aval local (`127.0.0.1:3050` = V1). Une seule
 * implémentation de la suppression, un seul propriétaire.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const APP_URL = process.env.APP_URL || 'http://127.0.0.1:3050'

export async function DELETE(requete: Request) {
  const userId = await userIdFromBearer(requete)
  if (!userId) {
    return Response.json({ erreur: 'Non authentifie' }, { status: 401 })
  }

  const secret = process.env.INTERNAL_API_SECRET
  if (!secret) {
    return Response.json(
      { erreur: 'INTERNAL_API_SECRET absent : suppression impossible.' },
      { status: 500 },
    )
  }

  let amont: Response
  try {
    amont = await fetch(`${APP_URL}/api/internal/compte-supprimer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify({ userId }),
      signal: AbortSignal.timeout(30_000),
    })
  } catch (e) {
    return Response.json(
      { erreur: `Suppression injoignable : ${(e as Error).message}` },
      { status: 502 },
    )
  }

  if (!amont.ok) {
    const detail = await amont.text().catch(() => '')
    return Response.json(
      { erreur: `Suppression refusée : ${detail.slice(0, 200)}` },
      { status: amont.status },
    )
  }

  return Response.json({ ok: true })
}
