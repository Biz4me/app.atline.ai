import { db } from './db'
import { activiteCourante } from './mlm/activite'
import { identite } from './import-contacts'
import { normaliserNumero } from './telephone'
import type { Prisma } from '@prisma/client'

/**
 * IMPORTER LES CONTACTS DU TÉLÉPHONE — l'écriture, côté serveur.
 *
 * 🧭 Jumeau de l'import tableur (`app/api/contacts/import/commit`), mais pour le
 * MOBILE : il reçoit une liste simple {prénom, nom, téléphone, e-mail} lue dans le
 * carnet du téléphone, et crée des PROSPECTS NOUVEAUX (source IMPORT) dans
 * l'activité COURANTE. Aucun champ ni enum nouveau → aucune migration.
 *
 * 🔴 ON DÉDUPLIQUE — ce que l'import tableur ne fait pas. Deux filets :
 *   · le mobile grise déjà les numéros présents (confort, avant même l'envoi) ;
 *   · ICI on revérifie contre la base AVANT d'écrire — le filet qui COMPTE : deux
 *     imports rapprochés, ou un numéro saisi entre-temps, créeraient un doublon.
 * Clé = derniers chiffres du numéro (indépendante du format, EXACTEMENT comme le
 * mobile), et à défaut de numéro l'e-mail. On dédoublonne aussi DANS le lot.
 *
 * 🔴 UNE ENTRÉE SANS NOM EST IGNORÉE (même règle que l'import tableur : sans nom,
 * l'app n'a rien à afficher). On RÉUTILISE `identite` (name/initials déduits) et
 * `normaliserNumero` (l'indicatif posé à la saisie) — jamais une deuxième façon de
 * faire la même chose.
 */

const ACCENTS = ['#F97316', '#14B8A6', '#8B5CF6', '#3B82F6', '#22C55E', '#EF4444']

export type EntreeTelephone = { prenom?: string; nom?: string; phone?: string; email?: string }
export type ResultatImport =
  | { ok: true; crees: number; ignores: number }
  | { ok: false; erreur: string }

/**
 * Les derniers chiffres d'un numéro : clé de dédup, indépendante du formatage.
 * Identique à `clePhone` du mobile (`apps/mobile/src/lib/carnet-telephone.ts`) —
 * les deux côtés comparent EXACTEMENT la même chose.
 */
const clePhone = (num: string): string => {
  const c = num.replace(/\D/g, '')
  return c.length > 9 ? c.slice(-9) : c
}

export async function importerDepuisTelephone(
  userId: string,
  entrees: EntreeTelephone[],
): Promise<ResultatImport> {
  const business = await activiteCourante(userId)
  if (!business) return { ok: false, erreur: "Aucune activité active." }

  // Le pays du distributeur donne l'indicatif (comme à la saisie d'un numéro).
  const moi = await db.user.findUnique({ where: { id: userId }, select: { country: true } })

  // Les clés DÉJÀ en base, dans CETTE activité : on ne crée jamais un doublon.
  const existants = await db.contact.findMany({
    where: { userId, mlmBusinessId: business.id },
    select: { phone: true, email: true },
  })
  const phonesVus = new Set<string>()
  const emailsVus = new Set<string>()
  for (const c of existants) {
    const k = c.phone ? clePhone(c.phone) : ''
    if (k) phonesVus.add(k)
    const e = c.email?.trim().toLowerCase()
    if (e) emailsVus.add(e)
  }

  const rows: Prisma.ContactCreateManyInput[] = []
  let ignores = 0
  // Plafond dur : un carnet énorme ne doit pas faire exploser une seule requête.
  for (const e of entrees.slice(0, 1000)) {
    const prenom = (e.prenom ?? '').trim()
    const nom = (e.nom ?? '').trim()
    const id = identite(prenom, nom)
    if (!id.name) {
      ignores++
      continue // sans nom, rien à afficher
    }

    const phone = e.phone ? normaliserNumero(e.phone.trim(), moi?.country) : ''
    const email = (e.email ?? '').trim().toLowerCase()
    const kPhone = phone ? clePhone(phone) : ''

    // Déjà en base, OU déjà vu plus haut dans le même lot → on ignore.
    const dejaLa = (!!kPhone && phonesVus.has(kPhone)) || (!!email && emailsVus.has(email))
    if (dejaLa) {
      ignores++
      continue
    }
    if (kPhone) phonesVus.add(kPhone)
    if (email) emailsVus.add(email)

    rows.push({
      userId,
      mlmBusinessId: business.id,
      kind: 'PROSPECT',
      name: id.name,
      firstName: prenom || null,
      lastName: nom || null,
      initials: id.initials,
      accent: ACCENTS[Math.floor(Math.random() * ACCENTS.length)],
      phone: phone || null,
      email: email || null,
      source: 'IMPORT',
      prospectStage: 'NOUVEAU',
    })
  }

  if (rows.length === 0) return { ok: true, crees: 0, ignores }
  const res = await db.contact.createMany({ data: rows })
  return { ok: true, crees: res.count, ignores }
}
