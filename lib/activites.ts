import { cache } from 'react'
import { db } from './db'

/**
 * DANS QUELLE ACTIVITÉ LE DISTRIBUTEUR TRAVAILLE-T-IL ?
 *
 * Un distributeur peut porter plusieurs activités MLM. Son choix vit dans
 * `UserPreferences.activeCompanyId`, et c'est lui qui décide à quelle activité
 * se rattachent ses contacts et ses rendez-vous.
 *
 * ── POURQUOI UNE FONCTION, ET PAS LE BLOC RECOPIÉ ─────────────────────────
 *
 * Mesuré dans `.ai` le 5 novembre 2026 : le même bloc de quatre lignes — lire
 * les préférences, chercher l'activité choisie, retomber sur la première —
 * était recopié **39 fois**, et **huit** l'avaient oublié. Ils prenaient la
 * première activité active, donc celle que la base rendait en premier, et un
 * contact pouvait atterrir dans la mauvaise sans que rien ne le dise.
 *
 * 🧭 Le défaut n'était pas l'oubli : c'était qu'il n'y avait rien à appeler.
 * Ici, il y a quelque chose à appeler.
 *
 * ⚠️ `lib/mlm/activite.ts` dit la même chose dans `.ai`. Deux dépôts, une
 * seule base : si la règle change ici, la changer là-bas.
 */

export type Activite = {
  id: string
  nom: string
  initiales: string
  couleur: string
  /** Vraie pour celle dans laquelle il travaille en ce moment. */
  courante: boolean
  /** Fausse pour une activité archivée, qu'on montre mais en retrait. */
  active: boolean
  /** Combien de gens elle porte. C'est le poids de l'activité, et la seule
   *  mesure qui ait un sens au moment de choisir où l'on travaille. */
  gens: number
}

/**
 * Toutes ses activités, celle qui est courante marquée.
 *
 * Ordre de décision pour la courante :
 *   1. celle qu'il a choisie, si elle lui appartient toujours ;
 *   2. sinon la première par position, **les actives d'abord** — une activité
 *      archivée ne doit pas passer devant une vivante.
 */
export const activitesDe = cache(async (userId: string): Promise<Activite[]> => {
  const [prefs, lignes, comptes] = await Promise.all([
    db.userPreferences.findUnique({
      where: { userId },
      select: { activeCompanyId: true },
    }),
    db.userMlmBusiness.findMany({
      where: { userId },
      orderBy: [{ active: 'desc' }, { position: 'asc' }],
      select: { id: true, mlmName: true, initials: true, color: true, active: true },
    }),
    // Un seul passage pour toutes les activités : une requête par ligne
    // ferait N+1 appels pour afficher une liste de deux éléments.
    db.contact.groupBy({ by: ['mlmBusinessId'], where: { userId }, _count: { _all: true } }),
  ])

  if (lignes.length === 0) return []

  // Le choix ne compte que s'il désigne encore une de SES activités : une
  // préférence devenue orpheline ne doit pas laisser l'app sans activité
  // courante.
  const choisie = prefs?.activeCompanyId
    ? lignes.find((l) => l.id === prefs.activeCompanyId)
    : undefined
  const couranteId = (choisie ?? lignes[0]).id

  const parActivite = new Map(comptes.map((c) => [c.mlmBusinessId, c._count._all]))

  return lignes.map((l) => ({
    id: l.id,
    nom: l.mlmName,
    initiales: l.initials,
    couleur: l.color,
    courante: l.id === couranteId,
    active: l.active,
    gens: parActivite.get(l.id) ?? 0,
  }))
})

/** La seule qui compte pour rattacher quelque chose. `null` s'il n'en a aucune. */
export const activiteCourante = cache(async (userId: string): Promise<Activite | null> => {
  const toutes = await activitesDe(userId)
  return toutes.find((a) => a.courante) ?? null
})
