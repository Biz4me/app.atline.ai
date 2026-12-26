import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk'
import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { db } from '@/lib/db'
import { genreContact, voixDuProspect } from '@/lib/voix-aria'

// Jeton d'entraînement Aria — AUTHENTIFIÉ (le vocal coûte : Deepgram + Groq + ElevenLabs).
// Crée la SimSession d'emblée ; la room s'appelle aria-<sessionId> : l'agent vocal renvoie
// le transcript dessus en fin d'appel (endpoint interne), le débrief le consomme ensuite.

const COLORS = new Set(['rouge', 'jaune', 'bleu', 'vert'])
const PHASES: Record<string, 'INVITATION' | 'SUIVI' | 'DEMARRAGE' | 'COACHING'> = {
  invitation: 'INVITATION', suivi: 'SUIVI', demarrage: 'DEMARRAGE', coaching: 'COACHING',
}
const KNOWLEDGE = new Set(['JAMAIS_FAIT', 'A_UN_AVIS', 'DEJA_FAIT_MLM'])

export async function POST(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  const userId = token?.id as string | undefined
  if (!userId) return NextResponse.json({ error: 'non authentifié' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const color = COLORS.has(body.color) ? body.color : 'bleu'
  const scenario = typeof body.scenario === 'string' && body.scenario ? body.scenario.slice(0, 60) : 'objection_pyramide'
  const phase = PHASES[body.phase] ?? 'INVITATION'
  const knowledge = KNOWLEDGE.has(body.knowledge) ? body.knowledge : 'JAMAIS_FAIT'
  const contactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null

  // Contact lié : vérifié comme appartenant à l'utilisateur (sinon ignoré)
  let pipelineContactId: string | null = null
  let contactGender: 'homme' | 'femme' | null = null
  if (contactId) {
    const owned = await db.contact.findFirst({ where: { id: contactId, userId }, select: { id: true, gender: true, firstName: true, name: true } })
    pipelineContactId = owned?.id ?? null
    // Civilité renseignée d'abord, sinon genre déduit du prénom (sans quoi un
    // contact « Jean » sans civilité sortait une voix de femme).
    const prenom = (owned?.firstName?.trim() || owned?.name?.split(/\s+/)[0] || '').trim()
    contactGender = genreContact({ gender: owned?.gender, prenom })
  }

  // Le slug seul ne dit pas ce que la simulation ENTRAÎNE : c'est la table
  // SimScenario qui porte le lien vers les compétences. Sans ce rattachement,
  // une session reste un score isolé, inexploitable pour recommander un
  // exercice. `findFirst` et non `findUnique` : un slug absent du catalogue
  // (scénario ajouté en admin mais pas encore semé) ne doit pas faire échouer
  // le lancement de la simulation.
  const catalogue = await db.simScenario
    .findFirst({ where: { slug: scenario }, select: { id: true } })
    .catch(() => null)

  const sim = await db.simSession.create({
    data: {
      userId,
      phase,
      characterId: scenario, // le scénario joué (bibliothèque de l'agent vocal)
      ...(catalogue ? { scenarioId: catalogue.id } : {}),
      difficulty: 'MOYEN',
      knowledgeLevel: knowledge as 'JAMAIS_FAIT' | 'A_UN_AVIS' | 'DEJA_FAIT_MLM',
      ...(pipelineContactId ? { pipelineContactId } : {}),
    },
    select: { id: true },
  })
  const roomName = `aria-${sim.id}`

  // La voix du prospect : tirée dans les 25 voix saved selon le GENRE, et SEMÉE
  // sur l'identité du contact → même prospect, même voix à chaque appel. Sans
  // contact (drill abstrait), on sème sur la session : variété, sans mémoire.
  const voiceId = voixDuProspect({ genre: contactGender, seed: pipelineContactId ?? sim.id })

  const at = new AccessToken(
    process.env.LIVEKIT_API_KEY!,
    process.env.LIVEKIT_API_SECRET!,
    { identity: userId, metadata: JSON.stringify({ color, scenario, ...(voiceId ? { voice_id: voiceId } : {}) }) },
  )
  at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true })
  // DISPATCH EXPLICITE : l'agent est enregistré sous un nom (aria-simulator) → LiveKit
  // ne l'envoie dans la room QUE si on le demande. Sans ce bloc, la room reste muette.
  at.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: 'aria-simulator', metadata: JSON.stringify({ color, scenario }) })],
  })

  return NextResponse.json({
    token: await at.toJwt(),
    url: process.env.LIVEKIT_URL!,
    sessionId: sim.id,
  })
}
