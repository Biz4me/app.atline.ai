import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { applyProfilePatch, readProfile } from '@/lib/profile-io'
import { anonymiserCompte } from '@/lib/supprimer-compte'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const profile = await readProfile(session.user.id)
  if (!profile) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(profile)
}

// Mise à jour des champs profil — logique PARTAGÉE avec le mobile (lib/profile-io).
export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const r = await applyProfilePatch(session.user.id, body)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json(r.user)
}

// Suppression de compte (déclenchée par l'utilisateur, avec confirmation côté UI).
// 🔴 ANONYMISATION, pas un `user.delete()` : voir `lib/supprimer-compte.ts`.
// L'ancienne version jetait sur les ~60 relations sans cascade et renvoyait un
// faux `delete_failed` — le compte n'était JAMAIS supprimé. Logique PARTAGÉE
// avec le mobile (route interne `/api/internal/compte-supprimer`).
export async function DELETE() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    await anonymiserCompte(session.user.id)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'delete_failed' }, { status: 500 })
  }
}
