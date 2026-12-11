import { NextRequest, NextResponse } from 'next/server'
import { anonymiserCompte } from '@/lib/supprimer-compte'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Endpoint INTERNE : suppression de compte déclenchée depuis le MOBILE.
// Même modèle de confiance que `contact-lookup` : pas de session, protégé par
// le secret partagé. Le userId vient du proxy mobile authentifié (Bearer), qui
// l'a tiré du jeton — jamais de confiance sans le secret.
// La LOGIQUE est partagée avec le web (`lib/supprimer-compte.ts`) : une seule
// implémentation de l'anonymisation, un seul propriétaire.
export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-internal-secret')
  if (!process.env.INTERNAL_API_SECRET || secret !== process.env.INTERNAL_API_SECRET) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }
  const body = await req.json().catch(() => null)
  const userId = typeof body?.userId === 'string' ? body.userId : ''
  if (!userId) return NextResponse.json({ error: 'userId manquant' }, { status: 400 })

  try {
    await anonymiserCompte(userId)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'delete_failed' }, { status: 500 })
  }
}
