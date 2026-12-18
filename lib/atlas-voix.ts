import { AccessToken, RoomAgentDispatch, RoomConfiguration } from "livekit-server-sdk"
import { db } from "@/lib/db"
import {
  VOIX_DORIAN,
  VOIX_SOLENE,
  voixActiveCoach,
  genreDeVoix,
  type VoixGenre,
} from "@/lib/voix-catalogue"

/**
 * LE COACHING PARLÉ — logique partagée web + mobile.
 *
 * 🔴 UNE SEULE SOURCE pour le quota et le jeton LiveKit. La route web
 * (`/api/atlas/voix/token`, cookie) et la route mobile
 * (`/api/auth/mobile/v1/atlas/voix/token`, Bearer) ne diffèrent QUE par la
 * façon d'obtenir l'userId ; tout le reste — quota semaine/jour, scope société,
 * dispatch explicite de l'agent `atlas-coach` — vit ici pour ne jamais dériver.
 *
 * L'agent est le MÊME pour les deux canaux : il est piloté par l'identité
 * (userId dans les métadonnées), écrit lui-même `ConsommationVocale` à la
 * fermeture, et coupe au bout de `secondesRestantes`. Rien à changer côté agent.
 */

export const VOIX = new Set(["dorian", "solene"])

// UN BUDGET PAR SEMAINE, ET UN PLAFOND PAR JOUR.
//
// Le budget hebdomadaire donne la souplesse (une vraie séance longue le jour
// d'un gros rendez-vous) ; le plafond quotidien empêche de brûler la semaine
// en un jour. Le plafond vaut deux septièmes du budget : on peut concentrer
// deux journées en une, jamais la semaine entière.
const DOSES: Record<string, { semaine: number; jour: number }> = {
  DISTRIBUTEUR: { semaine: 70 * 60, jour: 20 * 60 },
  PRO: { semaine: 140 * 60, jour: 40 * 60 },
  LEADER: { semaine: 280 * 60, jour: 80 * 60 },
}

// Minuit et lundi à l'heure de PARIS, pas UTC : en été la remise à zéro
// tomberait à 2 h du matin et surprendrait tout le monde.
function minuitParis(reculDeJours = 0): Date {
  const maintenant = new Date()
  const paris = new Date(maintenant.toLocaleString("en-US", { timeZone: "Europe/Paris" }))
  const decalage = maintenant.getTime() - paris.getTime()
  paris.setHours(0, 0, 0, 0)
  paris.setDate(paris.getDate() - reculDeJours)
  return new Date(paris.getTime() + decalage)
}

function debutDeSemaineParis(): Date {
  const paris = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Paris" }))
  // getDay() rend 0 pour dimanche : on ramène la semaine au LUNDI.
  const depuisLundi = (paris.getDay() + 6) % 7
  return minuitParis(depuisLundi)
}

async function etatDuQuota(userId: string) {
  const compte = await db.user.findUnique({ where: { id: userId }, select: { plan: true } })
  const dose = DOSES[compte?.plan ?? "DISTRIBUTEUR"] ?? DOSES.DISTRIBUTEUR

  const compter = async (depuis: Date) => {
    const r = await db.consommationVocale.aggregate({
      where: { userId, agent: "atlas", createdAt: { gte: depuis } },
      _sum: { dureeSecondes: true },
    })
    return Math.round(r._sum.dureeSecondes ?? 0)
  }
  const [semaine, jour] = await Promise.all([
    compter(debutDeSemaineParis()),
    compter(minuitParis()),
  ])
  const resteSemaine = dose.semaine - semaine
  const resteJour = dose.jour - jour
  // La plus contraignante des deux décide.
  return { dose, resteSemaine, resteJour, restant: Math.min(resteSemaine, resteJour) }
}

export type BudgetVoix = {
  resteSemaine: number
  resteJour: number
  doseSemaine: number
  doseJour: number
}

// Le budget SANS ouvrir de session : l'écran l'affiche au repos pour que
// l'utilisateur sache où il en est avant de parler.
export async function budgetVoix(userId: string): Promise<BudgetVoix> {
  const q = await etatDuQuota(userId)
  return {
    resteSemaine: Math.max(0, q.resteSemaine),
    resteJour: Math.max(0, q.resteJour),
    doseSemaine: q.dose.semaine,
    doseJour: q.dose.jour,
  }
}

export type SessionVoix =
  | {
      ok: false
      message: string
      resteSemaine: number
      doseSemaine: number
      doseJour: number
    }
  | {
      ok: true
      token: string
      url: string
      room: string
      secondesRestantes: number
      resteSemaine: number
      doseSemaine: number
      doseJour: number
    }

// Ouvre une session parlée : vérifie le quota, scope le RAG sur la société
// active, forge le jeton LiveKit avec DISPATCH EXPLICITE de `atlas-coach`
// (sans ce bloc la room reste muette). `ok:false` = quota atteint (429).
export async function creerSessionVoix(userId: string, voixDemandee: unknown): Promise<SessionVoix> {
  // La consommation est écrite par l'agent à la FERMETURE : une session en cours
  // n'y est pas encore, d'où le garde-fou côté agent qui coupe au temps restant.
  const { dose, resteSemaine, restant } = await etatDuQuota(userId)

  if (restant <= 0) {
    const semaineEpuisee = resteSemaine <= 0
    return {
      ok: false,
      message: semaineEpuisee
        ? "Tu as fait tes minutes de coaching parlé cette semaine. "
          + "Atlas t'attend à l'écrit, il se souvient de tout."
        : "Tu as fait ton maximum pour aujourd'hui. On se reparle demain — "
          + "et d'ici là Atlas est à l'écrit, il se souvient de tout.",
      resteSemaine: Math.max(0, resteSemaine),
      doseSemaine: dose.semaine,
      doseJour: dose.jour,
    }
  }

  // Société active : scope le RAG d'Atlas sur sa société, comme à l'écrit.
  const prefs = await db.userPreferences.findUnique({
    where: { userId },
    select: { activeCompanyId: true, coachGenre: true, coachVoixHomme: true, coachVoixFemme: true },
  })
  let mlmActif = ""
  const biz = prefs?.activeCompanyId
    ? await db.userMlmBusiness.findFirst({ where: { id: prefs.activeCompanyId, userId }, select: { mlmName: true } })
    : await db.userMlmBusiness.findFirst({ where: { userId }, orderBy: { position: "asc" }, select: { mlmName: true } })
  if (biz?.mlmName) mlmActif = biz.mlmName

  // LA VOIX DU COACH = le RÉGLAGE de l'utilisateur (genre actif → voix du genre),
  // avec repli Dorian/Solène. Un override explicite "dorian"/"solene" (ancien
  // bouton web) reste accepté comme simple bascule de genre. On passe l'id
  // Cartesia RÉSOLU : l'agent l'applique tel quel (comme la voix d'un prospect
  // pour Aria). Rien ne touche la mécanique d'Aria — on lit juste le réglage.
  const voix =
    voixDemandee === "solene"
      ? prefs?.coachVoixFemme || VOIX_SOLENE
      : voixDemandee === "dorian"
        ? prefs?.coachVoixHomme || VOIX_DORIAN
        : voixActiveCoach(prefs ?? {})

  // `secondesRestantes` voyage avec le reste : c'est l'agent qui coupera, parce
  // que lui seul sait quand la session se termine vraiment.
  const meta = JSON.stringify({ userId, voix, mlmActif, secondesRestantes: restant })
  // Une room par session : deux sessions ouvertes ne se parlent pas par-dessus.
  const room = `atlas-${userId}-${Date.now()}`

  const at = new AccessToken(process.env.LIVEKIT_API_KEY!, process.env.LIVEKIT_API_SECRET!, {
    identity: userId,
    metadata: meta, // secours : le worker lit le participant si le dispatch manque
  })
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true })
  at.roomConfig = new RoomConfiguration({
    // Le canal SÛR : agent disponible dès l'entrée, sans attendre l'utilisateur.
    agents: [new RoomAgentDispatch({ agentName: "atlas-coach", metadata: meta })],
  })

  return {
    ok: true,
    token: await at.toJwt(),
    url: process.env.LIVEKIT_URL!,
    room,
    secondesRestantes: restant,
    resteSemaine,
    doseSemaine: dose.semaine,
    doseJour: dose.jour,
  }
}

// ── LE RÉGLAGE DE LA VOIX DU COACH ──────────────────────────────────────────
// Un réglage de configuration, comme l'accent ou le thème : quel genre de coach
// (homme/femme) et quelle voix pour chaque genre. Persisté sur UserPreferences,
// donc il survit à une réinstallation de l'app.

export type ConfigVoixCoach = { genre: VoixGenre; voixHomme: string; voixFemme: string }

/** Le réglage actuel, repli Dorian/Solène quand rien n'a été choisi. */
export async function configVoix(userId: string): Promise<ConfigVoixCoach> {
  const p = await db.userPreferences.findUnique({
    where: { userId },
    select: { coachGenre: true, coachVoixHomme: true, coachVoixFemme: true },
  })
  return {
    genre: p?.coachGenre === "femme" ? "femme" : "homme",
    voixHomme: p?.coachVoixHomme || VOIX_DORIAN,
    voixFemme: p?.coachVoixFemme || VOIX_SOLENE,
  }
}

/**
 * Applique un changement de réglage et renvoie l'état résultant. Validation :
 * - `genre` ∈ {homme, femme} ;
 * - chaque fente n'accepte qu'une voix de SON genre (on ne met pas une voix
 *   féminine derrière le coach masculin).
 * Upsert car la ligne de préférences peut ne pas exister encore.
 */
export async function setConfigVoix(
  userId: string,
  patch: { genre?: unknown; voixHomme?: unknown; voixFemme?: unknown },
): Promise<ConfigVoixCoach> {
  const data: { coachGenre?: string; coachVoixHomme?: string; coachVoixFemme?: string } = {}
  if (patch.genre === "homme" || patch.genre === "femme") data.coachGenre = patch.genre
  if (typeof patch.voixHomme === "string" && genreDeVoix(patch.voixHomme) === "homme") data.coachVoixHomme = patch.voixHomme
  if (typeof patch.voixFemme === "string" && genreDeVoix(patch.voixFemme) === "femme") data.coachVoixFemme = patch.voixFemme
  await db.userPreferences.upsert({
    where: { userId },
    update: data,
    create: { userId, ...data },
  })
  return configVoix(userId)
}
