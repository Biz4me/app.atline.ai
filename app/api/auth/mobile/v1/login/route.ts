import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { noterEchec, noterSucces, secondesAvantDeblocage } from "@/lib/freinage-connexion"
import { issueRefreshToken, mintAccessToken, mobileUser } from "@/lib/auth-mobile"

// Connexion mobile. Rejoue EXACTEMENT la logique `authorize` de lib/auth.ts :
// identifiant = e-mail OU username, freinage AVANT bcrypt, mêmes réponses.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const identifier = String(body?.identifiant ?? body?.email ?? "").toLowerCase().trim()
  const password = String(body?.password ?? "")
  if (!identifier || !password) {
    return NextResponse.json({ error: "Identifiant et mot de passe requis" }, { status: 400 })
  }

  const user = await db.user.findFirst({ where: { OR: [{ email: identifier }, { username: identifier }] } })
  if (!user || !user.passwordHash) {
    return NextResponse.json({ error: "Identifiants incorrects" }, { status: 401 })
  }

  // 🔴 Le frein est AVANT bcrypt : un compte verrouillé ne coûte aucune vérif d'empreinte.
  const reste = secondesAvantDeblocage(user.lockedUntil)
  if (reste > 0) {
    return NextResponse.json({ error: `Trop de tentatives. Réessaie dans ${Math.ceil(reste / 60)} min.` }, { status: 423 })
  }

  const valid = await bcrypt.compare(password, user.passwordHash)
  if (!valid) {
    await noterEchec(user.id)
    return NextResponse.json({ error: "Identifiants incorrects" }, { status: 401 })
  }
  await noterSucces(user.id, user.failedLoginCount > 0 || user.lockedUntil != null)

  const [accessToken, refreshToken, user_] = await Promise.all([
    mintAccessToken(user.id, user.onboardingCompleted),
    issueRefreshToken(user.id, req.headers.get("user-agent")),
    mobileUser(user.id),
  ])
  return NextResponse.json({ accessToken, refreshToken, user: user_ })
}
