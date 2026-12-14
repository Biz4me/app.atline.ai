import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { sendVerificationEmail } from "@/lib/email-verification"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Renvoyer l'e-mail de confirmation. Réponse TOUJOURS générique (aucune énumération
// de comptes). Anti-abus : un seul renvoi toutes les 2 min par compte. N'agit que si
// le compte existe et n'est pas déjà vérifié ; un échec d'envoi est journalisé, jamais muet.
const RENVOI_MIN_MS = 2 * 60 * 1000

export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const email = String(body?.email ?? "").trim().toLowerCase()
  if (!email) return NextResponse.json({ error: "Email manquant" }, { status: 400 })

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, firstName: true, emailVerified: true },
  })
  // Compte inexistant ou déjà vérifié : on ne révèle rien, on ne renvoie rien.
  if (!user || user.emailVerified) return NextResponse.json({ ok: true })

  // Anti-abus : si un token a été créé il y a moins de 2 min, on ne renvoie pas.
  const dernier = await db.emailVerificationToken.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  })
  if (dernier && Date.now() - dernier.createdAt.getTime() < RENVOI_MIN_MS) {
    return NextResponse.json({ ok: true })
  }

  await db.emailVerificationToken.deleteMany({ where: { userId: user.id } }).catch(() => {})
  const envoye = await sendVerificationEmail(user.id, email, user.firstName ?? "")
  if (!envoye) console.warn(`[resend-verification] e-mail NON envoyé — user=${user.id} email=${email}`)
  return NextResponse.json({ ok: true })
}
