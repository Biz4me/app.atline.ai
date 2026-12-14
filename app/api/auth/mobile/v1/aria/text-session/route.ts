import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { creerSessionAria } from "@/lib/aria-session"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Démarre une simulation écrite SUR UNE COMPÉTENCE : le serveur dérive le scénario
// et la phase (jamais le client). Renvoie { sessionId, scenario, phase }.
export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const competenceId = typeof body.competenceId === "string" && body.competenceId ? body.competenceId : undefined
  const scenario = typeof body.scenario === "string" && body.scenario ? body.scenario : undefined
  const contactId = typeof body.contactId === "string" && body.contactId ? body.contactId : null
  if (!competenceId && !scenario) return NextResponse.json({ error: "competenceId requis" }, { status: 400 })

  const r = await creerSessionAria(userId, { competenceId, scenario, contactId })
  return NextResponse.json(r)
}
