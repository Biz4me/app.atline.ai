import { NextResponse } from "next/server"
import { OAuth2Client } from "google-auth-library"
import { trouverOuCreerParGoogle } from "@/lib/inscription"
import { issueRefreshToken, mintAccessToken, mobileUser } from "@/lib/auth-mobile"

// Connexion Google mobile : le client envoie l'idToken Google (frappé pour le
// client WEB = audience), on le vérifie, puis on trouve/crée l'utilisateur et on
// renvoie nos propres jetons (access + refresh), comme login/signup.
const WEB_CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? ""
const client = new OAuth2Client()

export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const idToken = String(body?.idToken ?? "")
  if (!idToken) return NextResponse.json({ error: "idToken requis" }, { status: 400 })

  let payload
  try {
    const ticket = await client.verifyIdToken({ idToken, audience: WEB_CLIENT_ID })
    payload = ticket.getPayload()
  } catch {
    return NextResponse.json({ error: "Jeton Google invalide" }, { status: 401 })
  }
  if (!payload?.email || !payload.email_verified) {
    return NextResponse.json({ error: "Compte Google non vérifié" }, { status: 401 })
  }

  const userId = await trouverOuCreerParGoogle({ email: payload.email, name: payload.name, photo: payload.picture })
  const user = await mobileUser(userId)
  const [accessToken, refreshToken] = await Promise.all([
    mintAccessToken(userId, user?.onboardingCompleted ?? false),
    issueRefreshToken(userId, req.headers.get("user-agent")),
  ])
  return NextResponse.json({ accessToken, refreshToken, user })
}
