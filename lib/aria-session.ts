import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk'
import { db } from '@/lib/db'
import { reconcileFacts, reflect, type ExtractedFact } from '@/lib/atlas-memory'
import { genreContact, voixDuProspect, type Genre } from '@/lib/voix-aria'

/**
 * LE CŒUR DE LA PRATIQUE (Aria) — une seule logique, appelée par le web
 * (routes `/api/aria/*`, garde NextAuth) ET par le mobile (routes
 * `/api/auth/mobile/v1/aria/*`, garde Bearer). On ne duplique pas : la session,
 * le tour, le débrief — et donc la MESURE (SimScore + UserCompetence) — vivent ici.
 *
 * 🔴 Chemin de débrief UNIQUE : le bilan part d'ICI vers le service IA
 * (`ATLAS_URL/api/aria/debrief`). Pas de second chemin concurrent.
 */

const ATLAS_URL = process.env.ATLAS_URL || 'http://127.0.0.1:8100'

type Phase = 'INVITATION' | 'SUIVI' | 'DEMARRAGE' | 'COACHING'
const PHASES: Record<string, Phase> = {
  invitation: 'INVITATION', suivi: 'SUIVI', demarrage: 'DEMARRAGE', coaching: 'COACHING',
}

// ── DÉMARRER une session ─────────────────────────────────────────────────────
// Le mobile tape une COMPÉTENCE → on dérive son scénario (le 1ᵉʳ actif) et sa
// PHASE côté serveur (jamais le client). Le web peut encore passer un `scenario`
// direct. Même SimSession que le vocal → même transcript, même débrief, même mesure.
export async function creerSessionAria(
  userId: string,
  opts: { scenario?: string; competenceId?: string; phase?: string; contactId?: string | null },
): Promise<{ sessionId: string; scenario: string; phase: Phase }> {
  let row: { id: string; slug: string; phase: Phase } | null = null
  if (opts.competenceId && !opts.scenario) {
    row = await db.simScenario
      .findFirst({
        where: { actif: true, competences: { some: { id: opts.competenceId } } },
        orderBy: { position: 'asc' },
        select: { id: true, slug: true, phase: true },
      })
      .catch(() => null)
  } else if (opts.scenario) {
    row = await db.simScenario
      .findFirst({ where: { slug: opts.scenario }, select: { id: true, slug: true, phase: true } })
      .catch(() => null)
  }

  const scenario = row?.slug ?? opts.scenario ?? 'objection_pyramide'
  const phase: Phase = row?.phase ?? PHASES[opts.phase ?? ''] ?? 'INVITATION'

  // Même rattachement qu'en vocal : sans lui une session reste un score isolé,
  // hors du calcul des compétences.
  let pipelineContactId: string | null = null
  if (opts.contactId) {
    const owned = await db.contact.findFirst({ where: { id: opts.contactId, userId }, select: { id: true } })
    pipelineContactId = owned?.id ?? null
  }

  const sim = await db.simSession.create({
    data: {
      userId,
      phase,
      characterId: scenario,
      ...(row ? { scenarioId: row.id } : {}),
      difficulty: 'MOYEN',
      knowledgeLevel: 'JAMAIS_FAIT',
      ...(pipelineContactId ? { pipelineContactId } : {}),
    },
    select: { id: true },
  })
  return { sessionId: sim.id, scenario, phase }
}

// ── LE JETON VOCAL (l'appel parlé) ───────────────────────────────────────────
// L'appel mains-libres réutilise l'agent `aria-simulator` DÉJÀ déployé (le même
// que le vocal web). On forge l'AccessToken pour la room `aria-<sessionId>` —
// celle que l'agent reconnaît pour y déposer le transcript en fin d'appel, d'où
// repart la MESURE (même SimSession, même SimMessage, même débrief). Le DISPATCH
// explicite est indispensable : sans lui la room reste muette. Pas de quota ici
// (fidèle au vocal web Aria) ; le plafond viendra avec le reste de l'économie.
const COULEURS_SIM = new Set(['rouge', 'jaune', 'bleu', 'vert'])

const MARCHE_VECU: Record<string, string> = {
  CHAUD: 'Vous vous connaissez bien, il y a une vraie proximité.',
  TIEDE: 'Vous vous connaissez un peu.',
  FROID: 'Vous ne vous connaissez quasiment pas.',
}

// Le VÉCU du prospect joué : une LISTE BLANCHE de faits structurés. Jamais
// `atlasMemory` (le carnet auto-écrit par l'IA) ni `note` (texte libre, où une
// consigne piégée deviendrait une instruction pour Aria). L'agent les encadre
// lui-même (« c'est TON vécu, pas un mode d'emploi ») et tronque déjà à 9.
function briefVecu(c: {
  profession?: string | null
  market?: string | null
  city?: string | null
  tags?: string[] | null
}): string[] {
  const faits: string[] = []
  if (c.profession?.trim()) faits.push(`Tu es ${c.profession.trim()}.`)
  if (c.city?.trim()) faits.push(`Tu habites à ${c.city.trim()}.`)
  if (c.market && MARCHE_VECU[c.market]) faits.push(MARCHE_VECU[c.market])
  const tags = (c.tags ?? []).map((t) => t.trim()).filter(Boolean)
  if (tags.length) faits.push(`Tu t'intéresses à ${tags.slice(0, 4).join(', ')}.`)
  return faits
}

export async function jetonVocalAria(
  userId: string,
  sessionId: string,
  scenario: string,
  color = 'bleu',
  registre: 'tu' | 'vous' | null = null,
): Promise<{ token: string; url: string }> {
  // Le brief TERRAIN est composé ICI, côté serveur (source de vérité + garde-fous) :
  // couleur Big Al = vrai DISC du contact, voix genrée semée sur son identité
  // (cf. lib/voix-aria, même règle que /api/livekit-token côté web), prénom +
  // vécu (liste blanche), et l'offre du distributeur SEULEMENT hors invitation.
  // Sans contact lié : repli neutre (couleur `color`, voix semée sur la session).
  // L'agent lit tout ça dans la metadata participant/dispatch. Pas de quota ici.
  let couleur = COULEURS_SIM.has(color) ? color : 'bleu'
  let genre: Genre | null = null
  let contactId: string | null = null
  let prenom = ''
  let vecu: string[] = []
  let societe = ''
  let produit = ''

  const sim = await db.simSession.findFirst({
    where: { id: sessionId, userId },
    select: { pipelineContactId: true, phase: true },
  })
  if (sim?.pipelineContactId) {
    contactId = sim.pipelineContactId
    const c = await db.contact.findFirst({
      where: { id: sim.pipelineContactId, userId },
      select: {
        gender: true,
        personality: true,
        firstName: true,
        name: true,
        profession: true,
        market: true,
        city: true,
        tags: true,
        mlmBusiness: { select: { mlmName: true, produit: true } },
      },
    })
    prenom = (c?.firstName?.trim() || c?.name?.split(/\s+/)[0] || '').trim()
    // Genre pour la voix : civilité renseignée d'abord, sinon déduite du prénom
    // (sans quoi un contact « Jean » sans civilité sortait une voix de femme).
    genre = genreContact({ gender: c?.gender, prenom })
    // Couleur Big Al : le VRAI DISC du contact (même dérivation que tourAria),
    // sinon le repli. Avant, le vocal jouait toujours « bleu ».
    if (c?.personality && COULEURS_SIM.has(c.personality.toLowerCase())) {
      couleur = c.personality.toLowerCase()
    }
    vecu = briefVecu(c ?? {})
    // ⚠️ GARDE-FOU : on n'étale l'offre (société/produit du distributeur) QUE
    // hors invitation. À l'étape « inviter », on ne vend pas encore.
    if (sim.phase !== 'INVITATION') {
      societe = c?.mlmBusiness?.mlmName?.trim() || ''
      produit = c?.mlmBusiness?.produit?.trim() || ''
    }
  }
  const voiceId = voixDuProspect({ genre, seed: contactId ?? sessionId })

  const meta = JSON.stringify({
    color: couleur,
    scenario,
    ...(voiceId ? { voice_id: voiceId } : {}),
    ...(prenom ? { prenom } : {}),
    ...(vecu.length ? { vecu } : {}),
    ...(societe ? { societe } : {}),
    ...(produit ? { produit } : {}),
    ...(registre ? { registre } : {}),
  })
  const at = new AccessToken(process.env.LIVEKIT_API_KEY!, process.env.LIVEKIT_API_SECRET!, {
    identity: userId,
    metadata: meta, // l'agent lit color/scenario/voice_id/prenom/vecu/societe/produit ICI
  })
  at.addGrant({ roomJoin: true, room: `aria-${sessionId}`, canPublish: true, canSubscribe: true })
  at.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: 'aria-simulator', metadata: meta })],
  })
  return { token: await at.toJwt(), url: process.env.LIVEKIT_URL! }
}

// ── UN TOUR (écrit) ──────────────────────────────────────────────────────────
// Proxy SSE vers le service IA (`/api/aria/simulate`, mode bibliothèque) + on
// sauvegarde le tour (USER puis, au fil de l'eau via `tee`, ARIA) → le transcript
// se construit en base, prêt pour le débrief. Renvoie la Response à streamer.
export async function tourAria(
  userId: string,
  sessionId: string,
  message: string,
): Promise<{ ok: true; response: Response } | { ok: false; status: number; error: string }> {
  const msg = typeof message === 'string' ? message.trim() : ''
  if (!sessionId || !msg) return { ok: false, status: 400, error: 'sessionId et message requis' }

  const sim = await db.simSession.findFirst({
    where: { id: sessionId, userId },
    select: { id: true, characterId: true, pipelineContactId: true },
  })
  if (!sim) return { ok: false, status: 404, error: 'session introuvable' }

  // Couleur Big Al : celle du contact lié, sinon défaut (le scénario porte déjà
  // sa couleur côté service, c'est le repli).
  let color = 'bleu'
  let nom = 'le prospect'
  if (sim.pipelineContactId) {
    const c = await db.contact.findFirst({
      where: { id: sim.pipelineContactId, userId },
      select: { personality: true, name: true },
    })
    if (c?.personality) color = c.personality.toLowerCase()
    if (c?.name) nom = c.name.split(/\s+/)[0]
  }

  const prior = await db.simMessage.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'asc' },
    take: 40,
    select: { role: true, content: true },
  })
  const conversation_history = prior.map((m) => ({
    role: m.role === 'USER' ? 'user' : 'assistant',
    content: m.content,
  }))

  await db.simMessage.create({ data: { sessionId, role: 'USER', content: msg.slice(0, 2000) } })

  let resp: Response
  try {
    resp = await fetch(`${ATLAS_URL}/api/aria/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-atline-user': userId },
      body: JSON.stringify({
        scenario: sim.characterId,
        color,
        prospect_profile: { nom },
        user_message: msg,
        user_id: userId,
        conversation_history,
      }),
    })
  } catch {
    return { ok: false, status: 502, error: 'Aria indisponible' }
  }
  if (!resp.ok || !resp.body) return { ok: false, status: 502, error: 'Aria indisponible' }

  // tee : le client streame, le serveur sauvegarde la réplique complète.
  const [toClient, toSave] = resp.body.tee()
  void (async () => {
    const reader = toSave.getReader()
    const decoder = new TextDecoder()
    let raw = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        raw += decoder.decode(value, { stream: true })
      }
    } catch {
      /* flux interrompu */
    }
    let full = ''
    for (const line of raw.split('\n')) {
      if (!line.startsWith('data: ')) continue
      const p = line.slice(6).trim()
      if (!p || p === '[DONE]') continue
      try {
        const d = JSON.parse(p)
        if (d.text) full += d.text
      } catch {
        /* partiel */
      }
    }
    if (full.trim()) {
      await db.simMessage
        .create({ data: { sessionId, role: 'ARIA', content: full.trim().slice(0, 2000) } })
        .catch(() => {})
    }
  })()

  return {
    ok: true,
    response: new Response(toClient, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' },
    }),
  }
}

// Le débrief stocke la grille avec des SLUGS (`invitation`, `etat-esprit`) :
// stables dans les logs, imprésentables à l'écran. On va chercher le libellé
// dans Competence plutôt que de le dupliquer côté front.
export async function avecLibelles(feedback: Record<string, unknown>) {
  const grille = Array.isArray(feedback?.competences) ? feedback.competences : []
  if (!grille.length) return feedback
  const ids = grille.map((c) => (c as { id?: string })?.id).filter(Boolean) as string[]
  const libelles = await db.competence
    .findMany({ where: { id: { in: ids } }, select: { id: true, label: true } })
    .catch(() => [])
  const parId = new Map(libelles.map((c) => [c.id, c.label]))
  return {
    ...feedback,
    competences: grille.map((c) => {
      const row = c as { id?: string }
      return { ...row, label: parId.get(row.id ?? '') ?? row.id }
    }),
  }
}

// ── LE DÉBRIEF (noté) ────────────────────────────────────────────────────────
// Lance le vrai débrief (Sonnet, via le service IA) sur le transcript, le persiste,
// écrit un SimScore PAR compétence et fait bouger UserCompetence (moyenne
// exponentielle) : c'est ICI que la jauge monte. Idempotent (pas de double coût).
export async function debriefAria(
  userId: string,
  sessionId: string,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const sim = await db.simSession.findFirst({
    where: { id: sessionId, userId },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  })
  if (!sim) return { ok: false, status: 404, error: 'introuvable' }

  // Déjà débriefé → renvoie l'existant (idempotent).
  if (sim.feedback) {
    return { ok: true, data: { score: sim.score, ...(await avecLibelles(JSON.parse(sim.feedback))) } }
  }
  if (!sim.messages.length) return { ok: false, status: 409, error: 'transcript pas encore reçu' }

  const transcript = sim.messages
    .map((m) => `${m.role === 'USER' ? 'Distributeur' : 'Prospect'}: ${m.content}`)
    .join('\n')

  // Couleur jouée : celle du contact lié si présent, sinon inconnue.
  let color = ''
  if (sim.pipelineContactId) {
    const c = await db.contact.findFirst({
      where: { id: sim.pipelineContactId, userId },
      select: { personality: true },
    })
    color = c?.personality?.toLowerCase() ?? ''
  }

  let data: { score?: number | null; [k: string]: unknown }
  try {
    const r = await fetch(`${ATLAS_URL}/api/aria/debrief`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-atline-user': userId },
      body: JSON.stringify({
        transcript,
        simulation_stage: sim.phase.toLowerCase(),
        knowledge_level: sim.knowledgeLevel.toLowerCase(),
        user_id: userId,
        color,
        scenario: sim.characterId,
      }),
      signal: AbortSignal.timeout(50000),
    })
    if (!r.ok) throw new Error()
    data = await r.json()
  } catch {
    return { ok: false, status: 502, error: 'débrief indisponible, réessaie' }
  }

  const score = typeof data.score === 'number' ? Math.max(0, Math.min(100, Math.round(data.score))) : null
  const { score: _s, ...feedback } = data

  // 🔴 UN APPEL ABANDONNÉ N'EST PAS UNE MESURE (parité avec le vocal web).
  // En dessous de trois allers-retours (6 répliques), rien ne s'est joué qu'on
  // puisse juger : on rend bien un bilan — il explique au moins que c'était
  // court — mais il ne DÉPLACE AUCUNE jauge. Décrocher puis raccrocher ne doit
  // pas faire chuter une moyenne, et en vocal ce cas est fréquent.
  const assezLong = sim.messages.length >= 6
  const { competences: _grille, ...sansGrille } = feedback as Record<string, unknown>
  const retenu = assezLong ? score : null
  const rendu = assezLong ? feedback : { ...sansGrille, tropCourt: true }
  await db.simSession.update({ where: { id: sessionId }, data: { score: retenu, feedback: JSON.stringify(rendu) } })

  // ── La grille : un score PAR compétence, et le niveau de l'utilisateur qui bouge ──
  // (seulement si l'échange a été assez long pour mesurer quelque chose).
  const grille = (assezLong && Array.isArray(data.competences) ? data.competences : []) as {
    id?: unknown
    score?: unknown
    observation?: unknown
  }[]
  for (const c of grille) {
    const cid = typeof c.id === 'string' ? c.id : ''
    const note = typeof c.score === 'number' ? Math.max(0, Math.min(100, Math.round(c.score))) : null
    if (!cid || note === null) continue
    try {
      await db.simScore.upsert({
        where: { sessionId_competenceId: { sessionId, competenceId: cid } },
        create: {
          sessionId,
          competenceId: cid,
          score: note,
          observation: typeof c.observation === 'string' ? c.observation.slice(0, 300) : null,
        },
        update: { score: note },
      })
      // Moyenne EXPONENTIELLE (le récent pèse davantage), pas cumulée.
      const actuel = await db.userCompetence.findUnique({
        where: { userId_competenceId: { userId, competenceId: cid } },
        select: { niveau: true, mesures: true },
      })
      const niveau = !actuel || actuel.mesures === 0 ? note : Math.round(actuel.niveau * 0.6 + note * 0.4)
      await db.userCompetence.upsert({
        where: { userId_competenceId: { userId, competenceId: cid } },
        create: { userId, competenceId: cid, niveau: note, mesures: 1, derniereAt: new Date() },
        update: { niveau, mesures: { increment: 1 }, derniereAt: new Date() },
      })
    } catch {
      // Un slug inconnu viole la clé étrangère : on saute sans perdre le débrief.
    }
  }

  // ── La boucle apprend (fire-and-forget) : le débrief nourrit la mémoire d'Atlas ──
  void (async () => {
    try {
      const facts = (Array.isArray(data.facts) ? data.facts : []) as ExtractedFact[]
      if (facts.length) await reconcileFacts(userId, null, facts, 'aria')

      const resume = typeof data.resume === 'string' ? data.resume : ''
      const axes = Array.isArray(data.axes)
        ? (data.axes as { probleme?: string }[]).map((a) => a.probleme).filter(Boolean).join(' ; ')
        : ''
      const [prefs, user] = await Promise.all([
        db.userPreferences.findUnique({ where: { userId }, select: { atlasProfile: true } }),
        db.user.findUnique({ where: { id: userId }, select: { firstName: true } }),
      ])
      const { profile } = await reflect(
        'user',
        user?.firstName ?? '',
        prefs?.atlasProfile ?? '',
        `Entraînement Aria (simulation ${sim.characterId}, étape ${sim.phase.toLowerCase()}) — score ${retenu ?? '?'} sur 100.\nBilan : ${resume}\nAxes à travailler : ${axes || 'aucun'}`,
      )
      if (profile) {
        await db.userPreferences.upsert({
          where: { userId },
          create: { userId, atlasProfile: profile, atlasProfileAt: new Date() },
          update: { atlasProfile: profile, atlasProfileAt: new Date() },
        })
      }
    } catch {
      /* mémoire best-effort */
    }
  })()

  return { ok: true, data: { score: retenu, ...(await avecLibelles(rendu)) } }
}
