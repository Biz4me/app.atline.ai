import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { creerSessionAria, jetonVocalAria } from "@/lib/aria-session"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// L'APPEL VOCAL mains-libres SUR UNE COMPÉTENCE. Même socle que l'écrit : le
// serveur dérive le scénario + la phase (jamais le client), crée la SimSession,
// PUIS forge le jeton LiveKit qui dépêche l'agent `aria-simulator` dans la room
// `aria-<sessionId>`. L'agent y dépose le transcript en fin d'appel → le débrief
// (noté) repart de la MÊME session que l'écrit. Renvoie { token, url, sessionId }.
export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const competenceId = typeof body.competenceId === "string" && body.competenceId ? body.competenceId : undefined
  const scenario = typeof body.scenario === "string" && body.scenario ? body.scenario : undefined
  const contactId = typeof body.contactId === "string" && body.contactId ? body.contactId : null
  // Registre choisi sur l'ecran « Pret a appeler » : le prospect tutoie ou vouvoie.
  const registre = body.registre === "vous" ? "vous" : body.registre === "tu" ? "tu" : null
  if (!competenceId && !scenario) return NextResponse.json({ error: "competenceId requis" }, { status: 400 })

  const sess = await creerSessionAria(userId, { competenceId, scenario, contactId })
  const jeton = await jetonVocalAria(userId, sess.sessionId, sess.scenario, "bleu", registre)
  return NextResponse.json({ ...jeton, sessionId: sess.sessionId })
}
