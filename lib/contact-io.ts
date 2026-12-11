import { db } from './db'
import { identite } from './import-contacts'
import { champDe, COLONNE_ETAPE, ETAPES_PAR_TYPE } from './fiche'
import { instantDuFuseau } from './temps'
import { normaliserNumero } from './telephone'

/**
 * ÉCRIRE UN CHAMP DE CONTACT — LE CHEMIN UNIQUE, partagé web + mobile.
 *
 * 🔴 POURQUOI CE FICHIER EXISTE. La validation d'un champ (vocabulaire fermé des
 * listes, étapes qui dépendent de la population, déduction `name`/`initials`,
 * indicatif du téléphone, changement de population qui déplace l'étape) vivait
 * dans `modifierChamp` (action serveur du web). Le mobile a besoin EXACTEMENT de
 * la même validation. Écrite deux fois, elle divergerait — un champ accepté ici
 * et refusé là, ou pire, un garde posé d'un seul côté. C'est la leçon de
 * `lib/fiche.ts` (une seule déclaration lue par l'écran ET l'écriture), poussée
 * d'un cran : une seule FONCTION d'écriture, lue par les deux surfaces.
 *
 * 🧭 `modifierChamp` (web) et la route `PATCH /api/auth/mobile/v1/contacts`
 * appellent tous deux ceci. La seule différence est l'ORIGINE de `userId`
 * (session NextAuth côté web, Bearer côté mobile) et l'invalidation de cache
 * (`revalidatePath`, propre au web) — donc elles restent chez l'appelant.
 *
 * ⚠️ ON RETOURNE L'ERREUR, ON NE LA LANCE PAS. Un message destiné à la personne
 * est une VALEUR DE RETOUR (Next masque le message d'une exception en prod). On
 * ne lance que ce qui ne peut venir que d'un défaut de code.
 */
export type ResultatChamp = { ok: true } | { ok: false; erreur: string }

export async function appliquerChampContact(
  userId: string,
  contactId: string,
  cle: string,
  brut: string,
): Promise<ResultatChamp> {
  const champ = champDe(cle)
  // ⚠️ `etape` n'est PAS dans `CHAMPS` : ses valeurs dépendent de la
  // population, donc elle a son propre chemin, juste en dessous.
  if (!champ && cle !== 'etape') throw new Error(`Champ inconnu : ${cle}`)

  const actuel = await db.contact.findFirst({
    where: { id: contactId, userId },
    select: { id: true, kind: true, firstName: true, lastName: true },
  })
  if (!actuel) return { ok: false, erreur: 'Ce contact est introuvable. Recharge la page.' }

  const v = brut.trim()
  const data: Record<string, unknown> = {}

  if (cle === 'etape') {
    const permises = ETAPES_PAR_TYPE[actuel.kind] ?? []
    if (v && !permises.some((e) => e.valeur === v)) {
      return { ok: false, erreur: `« ${v} » n'est pas une étape de cette population.` }
    }
    data[COLONNE_ETAPE[actuel.kind]] = v || null
  } else if (champ!.nature === 'liste') {
    if (v && !champ!.options?.some((o) => o.valeur === v)) {
      return { ok: false, erreur: `« ${v} » n'est pas une valeur attendue pour « ${champ!.label} ».` }
    }
    data[cle] = v || null

    /**
     * 🔴 CHANGER DE POPULATION DÉPLACE L'ÉTAPE, SINON LA FICHE MENT.
     *
     * Un prospect en CLOSING qui devient client garderait `clientStage` nul :
     * l'écran dirait « Sans étape » et le prochain pas perdrait sa raison.
     * On pose la PREMIÈRE étape de la nouvelle population, et on garde
     * l'ancienne colonne (c'est le souvenir de la façon dont il est arrivé).
     */
    if (cle === 'kind' && v && v !== actuel.kind) {
      const colonne = COLONNE_ETAPE[v]
      const premiere = ETAPES_PAR_TYPE[v]?.[0]?.valeur
      if (colonne && premiere) data[colonne] = premiere
    }
  } else if (champ!.nature === 'date') {
    if (!v) data[cle] = null
    else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, erreur: 'Une date s’écrit AAAA-MM-JJ.' }
      // ⚠️ MIDI DU FUSEAU, jamais minuit : minuit à Paris est la veille en UTC
      // une partie de l'année, et l'anniversaire se décalerait d'un jour.
      const d = instantDuFuseau(v, '12:00')
      if (!d) return { ok: false, erreur: 'Cette date n’existe pas.' }
      data[cle] = d
    }
  } else if (champ!.nature === 'entier') {
    if (!v) data[cle] = 0
    else {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0) return { ok: false, erreur: 'Il faut un nombre entier.' }
      data[cle] = n
    }
  } else if (champ!.nature === 'etiquettes') {
    // Les doublons se perdent à la casse près : « Filleul » et « filleul » sont
    // la même étiquette, et deux lignes pour une idée est le défaut qu'on corrige.
    const vues = new Map<string, string>()
    for (const t of v.split(',').map((x) => x.trim())) {
      if (t && !vues.has(t.toLowerCase())) vues.set(t.toLowerCase(), t)
    }
    data[cle] = [...vues.values()]
  } else if (champ!.nature === 'tel') {
    // LE NUMÉRO PREND SON INDICATIF À LA SAISIE : WhatsApp ne route qu'un numéro
    // international, et on ne devine pas l'indicatif — on s'appuie sur le pays du
    // distributeur (en base, obligatoire). Voir `lib/telephone.ts`.
    const moi = await db.user.findUnique({ where: { id: userId }, select: { country: true } })
    data[cle] = normaliserNumero(v, moi?.country) || null
  } else {
    data[cle] = v || null
  }

  /**
   * ⚠️ `name` ET `initials` SE DÉDUISENT, ils ne se saisissent pas. Trois
   * sources pour une identité (prénom, nom, un `name` libre) finissent par
   * diverger, et plus rien ne dit laquelle croire. Même règle que l'import.
   */
  if (cle === 'firstName' || cle === 'lastName') {
    const prenom = cle === 'firstName' ? v : (actuel.firstName ?? '')
    const nom = cle === 'lastName' ? v : (actuel.lastName ?? '')
    if (!prenom && !nom) return { ok: false, erreur: 'Il faut au moins un prénom.' }
    const id2 = identite(prenom, nom)
    data.name = id2.name
    data.initials = id2.initials
  }

  // 🔴 Le propriétaire est DANS le `where`. `updateMany` et non `update` :
  // `update` exige une clé unique et ne sait pas filtrer sur `userId`.
  await db.contact.updateMany({ where: { id: contactId, userId }, data })
  return { ok: true }
}
