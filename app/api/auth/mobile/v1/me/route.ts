import { NextResponse } from "next/server"
import { mobileUser, userIdFromBearer } from "@/lib/auth-mobile"

// Profil de la session courante, pour le gating côté mobile. Lit le Bearer.
export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const user = await mobileUser(userId)
  if (!user) return NextResponse.json({ error: "Compte introuvable" }, { status: 401 })
  return NextResponse.json({ user })
}
