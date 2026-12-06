import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { applyProfilePatch, readProfile } from "@/lib/profile-io"

// PROFIL mobile — lecture (GET) + écriture (PATCH) des champs profil de la session
// courante, authentifié au Bearer. 🔴 Même logique que le web (`/api/me`) via
// `lib/profile-io` → zéro divergence. SÉPARÉ de `/me` (qui reste l'identité LÉGÈRE
// du démarrage/gating : les 8 champs, appelé à chaque lancement). Ici = le profil
// COMPLET, chargé seulement quand on ouvre un écran du Profil. Surface versionnée
// `/v1` = contrat stable qui survivra au déménagement vers api.atline.ai.

export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const profil = await readProfile(userId)
  if (!profil) return NextResponse.json({ error: "Compte introuvable" }, { status: 401 })
  return NextResponse.json({ profil })
}

export async function PATCH(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = await req.json().catch(() => null)
  const r = await applyProfilePatch(userId, body)
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ profil: r.user })
}
