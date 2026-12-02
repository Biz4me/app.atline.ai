import { NextResponse } from "next/server"
import { mintAccessToken, mobileUser, rotateRefreshToken } from "@/lib/auth-mobile"

// Renouvelle l'access token depuis le refresh token, AVEC rotation (l'ancien
// refresh est révoqué, un nouveau est émis). 401 si le refresh est invalide /
// expiré / révoqué -> le client doit renvoyer vers la connexion.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const raw = String(body?.refreshToken ?? "")
  if (!raw) return NextResponse.json({ error: "refreshToken requis" }, { status: 400 })

  const rot = await rotateRefreshToken(raw, req.headers.get("user-agent"))
  if (!rot) return NextResponse.json({ error: "Session expirée" }, { status: 401 })

  const user = await mobileUser(rot.userId)
  const accessToken = await mintAccessToken(rot.userId, user?.onboardingCompleted ?? false)
  return NextResponse.json({ accessToken, refreshToken: rot.refreshToken, user })
}
