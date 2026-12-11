import { userIdFromBearer } from '@/lib/auth-mobile'

/**
 * LE PLAN DU JOUR, DEPUIS LE MOBILE — surface Bearer, DANS V1.
 *
 * 🔴 Rapatriée de V2 le 11 déc 2026 (suppression de V2). Le VRAI moteur vit ici
 * même (`/api/plan/today`, cascade 5 niveaux + gate Fondation). On ne fait
 * qu'AUTHENTIFIER (le Bearer dit QUI) puis transmettre avec le secret interne à
 * l'aval local (`127.0.0.1:3050` = V1). On n'écrit RIEN du moteur deux fois.
 *
 * L'écran du coach s'en sert pour poser 3 amorces contextuelles (une par nature :
 * compétence · contact · contenu) selon où en est la personne.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const APP_URL = process.env.APP_URL || 'http://127.0.0.1:3050'

export async function GET(requete: Request) {
  const userId = await userIdFromBearer(requete)
  if (!userId) {
    return Response.json({ erreur: 'Non authentifie' }, { status: 401 })
  }

  const secret = process.env.INTERNAL_API_SECRET
  if (!secret) {
    return Response.json({ erreur: 'INTERNAL_API_SECRET absent : impossible d’atteindre le plan.' }, { status: 500 })
  }

  let amont: Response
  try {
    amont = await fetch(`${APP_URL}/api/plan/today`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify({ userId }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (e) {
    return Response.json({ erreur: `Le plan est injoignable : ${(e as Error).message}` }, { status: 502 })
  }

  const data = await amont.json().catch(() => ({}))
  return Response.json(data, { status: amont.status })
}
