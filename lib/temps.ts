/**
 * L'HEURE, ET LE SEUL ENDROIT OÙ ELLE EST DÉCIDÉE.
 *
 * 🔴 CE FICHIER N'IMPORTE NI PRISMA NI RIEN DE SERVEUR, et c'est la raison
 * d'être de son existence : l'écran d'agenda tourne dans le navigateur et
 * AFFICHE une heure, l'action serveur l'ÉCRIT. Les deux doivent parler du même
 * fuseau. Posé dans `lib/agenda.ts`, il aurait tiré le moteur de base de
 * données dans le paquet client — exactement le problème qui a fait naître
 * `lib/seuils.ts`. Recopié des deux côtés, il aurait donné deux horloges.
 */

/**
 * ⚠️ EN DUR JUSQU'À CE QU'UN DISTRIBUTEUR VIVE AILLEURS. Le jour venu, c'est
 * le fuseau du COMPTE qu'il faudra lire, pas celui du navigateur : un
 * rendez-vous se tient à l'heure de celui qui le prend, pas à celle de
 * l'appareil qui le consulte.
 */
export const FUSEAU = 'Europe/Paris'

const MORCEAUX = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSEAU,
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

/**
 * LE JOUR CIVIL d'un instant, dans le fuseau — « 2026-11-05 ».
 *
 * ⚠️ `en-CA` n'est pas une coquetterie : c'est le seul identifiant de langue
 * qui formate nativement en `AAAA-MM-JJ`, donc comparable et directement
 * utilisable par un `<input type="date">`.
 */
/**
 * QUAND C'ÉTAIT, dit court — pour une liste qu'on parcourt.
 *
 * 🧭 ON NE DIT PAS LA MÊME CHOSE SELON L'ÂGE. « Aujourd'hui, 14:02 » répond à
 * « c'était quand tout à l'heure » ; « 3 novembre » répond à « c'était
 * laquelle ». Une date complète sur les trois dernières heures est illisible,
 * et une heure sur un fil de la semaine dernière ne sert à rien.
 *
 * ⚠️ ON COMPARE DES JOURS DU FUSEAU, pas des millisecondes. À 00h30, « il y a
 * deux heures » est HIER — et un écart calculé en heures dirait « aujourd'hui »
 * avec l'air d'avoir raison.
 */
const HEURE_FR = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: FUSEAU,
})
const JOUR_FR = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  timeZone: FUSEAU,
})
const DATE_FR = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: FUSEAU,
})

export function quandCourt(d: Date, avecHeure = true, maintenant = new Date()): string {
  /**
   * ⚠️ L'HEURE N'EST PAS TOUJOURS UNE INFORMATION. Sur la liste des
   * conversations, oui : deux fils du même jour portent souvent la même
   * ouverture, et l'heure est la seule chose qui les sépare.
   *
   * 🔴 SUR LES SUJETS, ELLE MENT. `AtlasFact.lastSeenAt` est bougé aussi par
   * la **consolidation nocturne** : six sujets affichaient « Aujourd'hui,
   * 04:15 », ce qui se lit « tu en as parlé à 4h du matin » alors que c'est
   * le travail de 3h15 qui les a ré-observés. Le JOUR reste vrai — le sujet
   * était vivant hier soir —, la minute ne l'est pas. On la retire là où elle
   * donne une précision qu'on n'a pas.
   */
  const h = avecHeure ? `, ${HEURE_FR.format(d)}` : ''
  const jour = jourDuFuseau(d)
  const aujourdhui = jourDuFuseau(maintenant)
  if (jour === aujourdhui) return `Aujourd’hui${h}`

  const hier = jourDuFuseau(new Date(maintenant.getTime() - 86_400_000))
  if (jour === hier) return `Hier${h}`

  /**
   * ⚠️ L'HEURE PARTOUT, ET PAS SEULEMENT AUJOURD'HUI. Mesuré sur les vraies
   * conversations le 10 novembre 2026 : **100 lignes pour 53 ouvertures
   * distinctes**, donc 62 lignes partagent leur début avec une autre. Sans
   * l'heure, deux conversations du même jour sont littéralement
   * indiscernables — même titre, même « jeudi ». L'heure est ce qui les
   * sépare, et elle ne coûte rien.
   */
  const ilYaSixJours = jourDuFuseau(new Date(maintenant.getTime() - 6 * 86_400_000))
  if (jour > ilYaSixJours) return `${JOUR_FR.format(d)}${h}`

  return `${DATE_FR.format(d)}${h}`
}

export const jourDuFuseau = (d: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU }).format(d)

/** De combien de minutes le fuseau avance sur UTC, à CET instant-là. */
function decalage(instant: Date): number {
  const p = Object.fromEntries(MORCEAUX.formatToParts(instant).map((x) => [x.type, x.value]))
  // `% 24` : selon la version d'ICU, minuit se formate « 24 » plutôt que « 00 ».
  const commeSiUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second)
  return (commeSiUTC - instant.getTime()) / 60_000
}

/**
 * L'INSTANT RÉEL d'une heure LUE SUR UNE HORLOGE du fuseau.
 *
 * 🔴 C'EST UNE HEURE DE PENDULE QU'ON SAISIT, PAS UN INSTANT. Quelqu'un tape
 * « 14:30 » en pensant à son horloge à lui. Le serveur, lui, tourne en UTC :
 * `new Date('2026-07-10T14:30')` y vaut 14:30 UTC, c'est-à-dire **16 h 30 à
 * Paris**. Deux heures d'écart l'été, une l'hiver — sur un agenda, c'est le
 * pire défaut possible, et il est parfaitement silencieux.
 *
 * ⚠️ DEUX PASSES, ET LA SECONDE N'EST PAS DU LUXE : le décalage dépend de
 * l'instant, et la première estimation peut tomber du mauvais côté d'un
 * changement d'heure. On recalcule le décalage à l'instant corrigé.
 *
 * Rend `null` sur une saisie qui n'a pas la bonne forme — jamais une date
 * approximative, qui s'écrirait en base sans que personne la voie.
 */
/**
 * 🔴 UNE DATE QUI N'EXISTE PAS NE DEVENAIT PAS `null`, ELLE DEVENAIT UNE
 * AUTRE DATE. Corrigé le 16 novembre 2026, trouvé en sondant la production.
 *
 * `Date.parse('2026-02-31T12:00:00Z')` ne refuse pas : il **reporte** au
 * 3 mars. Donc `instantDuFuseau` rendait un instant parfaitement valide, le
 * contrôle `if (!d)` de `modifierChamp` ne se déclenchait jamais, et son
 * message « Cette date n'existe pas » était **du code mort**. Mesuré : un
 * anniversaire saisi au 31 février s'enregistrait au 3 mars, sans un mot.
 *
 * 🧭 Corrigé ICI et non chez l'appelant : `ajouterRendezVous` passe par la
 * même fonction, et aurait gardé le défaut. Un report silencieux sur un
 * rendez-vous est pire que sur un anniversaire.
 */
export function instantDuFuseau(date: string, heure: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(heure)) return null
  const naif = Date.parse(`${date}T${heure}:00Z`)
  if (Number.isNaN(naif)) return null
  const premiere = naif - decalage(new Date(naif)) * 60_000
  const instant = new Date(naif - decalage(new Date(premiere)) * 60_000)

  // ⚠️ ON RELIT DANS LE FUSEAU DE DÉPART, pas en UTC : à minuit, l'instant
  // parisien tombe la veille en UTC une partie de l'année, et la comparaison
  // crierait sur des dates parfaitement bonnes.
  const relu = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSEAU,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant)
  if (relu !== date) return null

  return instant
}
