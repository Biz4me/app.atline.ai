import { NextResponse } from "next/server"
import { revokeRefreshToken } from "@/lib/auth-mobile"

// Déconnexion de cet appareil : révoque le refresh token. L'access token restant
// (court) expire tout seul. Toujours 200, même si le token est déjà invalide.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  const raw = String(body?.refreshToken ?? "")
  if (raw) await revokeRefreshToken(raw)
  return NextResponse.json({ ok: true })
}
