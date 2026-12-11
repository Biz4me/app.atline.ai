import { userIdFromBearer } from '@/lib/auth-mobile'

/**
 * ÉCRIRE AU COACH, DEPUIS LE MOBILE — surface mobile Bearer, DANS V1.
 *
 * 🔴 Rapatriée de V2 (`app.atline.online`) le 11 déc 2026, en vue de la
 * suppression de V2 : RN tournait entièrement sur `coach.atline.ai` (= V2). Cette
 * route vit désormais dans `app.atline.ai`, à côté de la VRAIE route coach.
 *
 * La vraie route (`/api/atlas/chat`) monte le contexte, persiste la conversation
 * et déclenche le résumé roulant. Ici on ne fait qu'AUTHENTIFIER : pas de session
 * côté mobile, le Bearer dit QUI (frappé du même `NEXTAUTH_SECRET` que le cookie
 * web), puis on transmet à l'aval avec le secret interne. Comme on est MAINTENANT
 * dans le même service, l'aval est `127.0.0.1:3050` (V1 lui-même) : un saut local.
 * Une seule implémentation du coach, trois portes (session web, Bearer mobile,
 * secret interne pour l'agent vocal). Plus tard, on pourra INLINER l'aval ici.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const APP_URL = process.env.APP_URL || 'http://127.0.0.1:3050'

export async function POST(requete: Request) {
  // 1. L'identité, sinon rien. Pas de session côté mobile : le Bearer EST la garde.
  const userId = await userIdFromBearer(requete)
  if (!userId) {
    return Response.json({ erreur: 'Non authentifie' }, { status: 401 })
  }

  // 2. Sans secret, l'aval refuserait tout : autant le dire ici plutôt que de
  //    laisser l'écran afficher un échec sans cause.
  const secret = process.env.INTERNAL_API_SECRET
  if (!secret) {
    return Response.json(
      { erreur: 'INTERNAL_API_SECRET absent : impossible d’atteindre le coach.' },
      { status: 500 },
    )
  }

  let corps: Record<string, unknown>
  try {
    corps = await requete.json()
  } catch {
    return Response.json({ erreur: 'corps illisible' }, { status: 400 })
  }

  const query = String(corps.query ?? '').trim()
  if (!query) {
    return Response.json({ erreur: 'rien à dire' }, { status: 400 })
  }

  // 3. On transmet à la vraie route, avec le userId du Bearer (jamais du client).
  //    Pas de `mode: 'voix'` : à l'écrit on peut lire, donc le coach a droit au
  //    contexte complet et à une réponse développée.
  let amont: Response
  try {
    amont = await fetch(`${APP_URL}/api/atlas/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify({
        query,
        userId,
        ...(corps.conversationId ? { conversationId: corps.conversationId } : {}),
        ...(corps.contactId ? { contactId: corps.contactId } : {}),
        ...(corps.contexte ? { contexte: corps.contexte } : {}),
      }),
      // Une réponse longue peut prendre du temps à se dérouler en entier.
      signal: AbortSignal.timeout(180_000),
    })
  } catch (e) {
    return Response.json(
      { erreur: `Le coach est injoignable : ${(e as Error).message}` },
      { status: 502 },
    )
  }

  if (!amont.ok || !amont.body) {
    const detail = await amont.text().catch(() => '')
    return Response.json(
      { erreur: `Le coach a refusé : ${detail.slice(0, 200)}` },
      { status: amont.status },
    )
  }

  // 4. Le flux SSE passe tel quel, et l'identifiant du fil avec lui : c'est par
  //    cet en-tête que l'écran sait dans quelle conversation il écrit. Aucun
  //    tampon (`no-transform`) pour que les jetons arrivent au fil de l'eau,
  //    comme chez ChatGPT ou Claude.
  const entetes = new Headers({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  })
  const fil = amont.headers.get('X-Conversation-Id')
  if (fil) entetes.set('X-Conversation-Id', fil)
  // L'id de CE message voyage avec le fil : l'écran y rattache le 👍/👎.
  const idMessage = amont.headers.get('X-Message-Id')
  if (idMessage) entetes.set('X-Message-Id', idMessage)

  return new Response(amont.body, { headers: entetes })
}
