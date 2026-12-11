/**
 * LES NUMÉROS, AVEC LEUR INDICATIF.
 *
 * ── 🔴 POURQUOI CE FICHIER EXISTE (18 novembre 2026) ──────────────────────
 *
 * WhatsApp ne sait router qu'un numéro international. Mesuré sur la
 * production : **29 contacts portaient un numéro national, 1 seul un numéro
 * international** — et le lien WhatsApp était allumé pour les 30. Il menait
 * donc à une erreur 29 fois sur 30, ce qui ressemble à un bug de WhatsApp et
 * pas au nôtre.
 *
 * Patrice : *« on doit imposer l'indicatif dans le renseignement du numéro »*.
 * C'est le bon endroit : on répare à la SAISIE, pas à l'affichage.
 *
 * ── 🧭 CE N'EST PAS DEVINER, C'EST CONVERTIR ──────────────────────────────
 *
 * La maison a une règle écrite : *« on ne devine PAS l'indicatif : préfixer
 * 33 serait inventer le pays de quelqu'un »*. Elle tient toujours, et ce
 * fichier ne la casse pas — il s'appuie sur une chose qu'on SAIT :
 *
 *   · le pays du DISTRIBUTEUR est en base, obligatoire, avec un défaut
 *     (`User.country`). Vérifié le 18 novembre : les huit comptes réels en
 *     portent un ;
 *   · un numéro écrit `0X XX XX XX XX` est un numéro NATIONAL de ce pays-là,
 *     et le convertir n'invente rien — c'est la même numérotation, écrite
 *     autrement.
 *
 * ⚠️ ET LA LIMITE SE DIT. Un numéro belge s'écrit aussi `0…`. La conversion
 * s'appuie sur le pays du DISTRIBUTEUR, pas sur celui du contact : elle sera
 * donc fausse le jour où un distributeur français note le portable d'un
 * contact belge sans son indicatif. C'est exactement pour ça que le résultat
 * **s'affiche immédiatement dans la rangée** — pour être corrigeable à la
 * seconde où quelqu'un le regarde.
 */

/**
 * LES CINQ PAYS QUE L'APP PROPOSE, et eux seuls.
 *
 * 🧭 La même liste que `lib/moi.ts` : ajouter un pays au profil sans l'ajouter
 * ici donnerait un distributeur dont les numéros ne se normalisent jamais, en
 * silence. ⚠️ `FR` traîne en base à côté de `France` — on lit les deux plutôt
 * que de corriger quelqu'un.
 */
export const INDICATIFS: Record<string, string> = {
  france: '33',
  fr: '33',
  belgique: '32',
  be: '32',
  suisse: '41',
  ch: '41',
  luxembourg: '352',
  lu: '352',
  canada: '1',
  ca: '1',
}

export const indicatifDe = (pays: string | null | undefined): string | null =>
  INDICATIFS[(pays ?? '').trim().toLowerCase()] ?? null

/**
 * CE QUE LE CHOIX D'INDICATIF PROPOSE, DANS LA FICHE.
 *
 * 🧭 Patrice, le 18 novembre 2026 : *« je pensais qu'on allait mettre
 * l'indicatif dans la fiche. En plus ça nous prépare pour le jour où on aura
 * d'autres pays. »* Il a raison contre ma première version, et pour une
 * raison qui compte : **la mienne était invisible**. Elle prenait le pays du
 * distributeur et convertissait en silence — un Français qui note le portable
 * d'un contact belge obtenait un numéro faux sans jamais le voir.
 *
 * Posé dans la fiche, l'indicatif se corrige AVANT d'être faux.
 *
 * ⚠️ LA FRANCE EN PREMIER, et c'est le défaut. Pas parce qu'elle vaut mieux :
 * parce que c'est le pays de tous les comptes d'aujourd'hui, et qu'un défaut
 * juste neuf fois sur dix coûte moins qu'un champ vide à remplir à chaque
 * fois. Le jour où un distributeur est ailleurs, c'est SON pays qui doit
 * arriver en tête — `indicatifDe(moi.country)` le donne déjà.
 */
export const CHOIX_INDICATIFS: { code: string; pays: string }[] = [
  { code: '33', pays: 'France' },
  { code: '32', pays: 'Belgique' },
  { code: '41', pays: 'Suisse' },
  { code: '352', pays: 'Luxembourg' },
  { code: '1', pays: 'Canada' },
]

export const INDICATIF_DEFAUT = '33'

/**
 * SÉPARER UN NUMÉRO EN INDICATIF + RESTE, pour l'afficher dans deux champs.
 *
 * ⚠️ ON ESSAIE LES PLUS LONGS D'ABORD. `+352…` commence par `+35`, mais aussi
 * par `+3` : pris dans l'autre sens, le Luxembourg deviendrait un numéro
 * grec amputé de deux chiffres. Les codes se lisent du plus long au plus
 * court, toujours.
 */
export function separerNumero(numero: string | null | undefined): {
  indicatif: string
  reste: string
} {
  const t = (numero ?? '').trim()
  const sans = t.startsWith('+') ? t.slice(1) : /^00\d/.test(t) ? t.slice(2) : null
  if (sans === null) return { indicatif: INDICATIF_DEFAUT, reste: t }
  const chiffres = sans.replace(/\D/g, '')
  const codes = [...CHOIX_INDICATIFS.map((c) => c.code)].sort((a, b) => b.length - a.length)
  for (const code of codes) {
    if (chiffres.startsWith(code)) return { indicatif: code, reste: chiffres.slice(code.length) }
  }
  // Un indicatif qu'on ne connaît pas : on ne le jette pas, on le garde
  // entier dans le champ. Un numéro étranger vaut mieux qu'un numéro amputé.
  return { indicatif: INDICATIF_DEFAUT, reste: t }
}

/**
 * RECOLLER L'INDICATIF ET LE NUMÉRO.
 *
 * 🔴 LE ZÉRO DE TÊTE TOMBE. Quelqu'un qui choisit « +33 » et tape son numéro
 * comme il l'a toujours écrit — « 06 90 55 72 38 » — produirait
 * `+33 06 90…`, et `wa.me` recevrait `33069055…` : un numéro qui n'existe
 * pas. L'erreur serait invisible jusqu'au moment où WhatsApp s'ouvre sur un
 * message d'erreur.
 */
export function composerNumero(indicatif: string, reste: string): string {
  const t = reste.trim()
  /**
   * 🔴 UN NUMÉRO COLLÉ GARDE LE SIEN. Trouvé par la suite le 18 novembre
   * 2026 : coller « +33 6 12 34 56 78 » dans le champ du NUMÉRO, alors que
   * le déroulant dit déjà « +33 », produisait **+3333612345678**. Préfixé
   * deux fois, et rien ne l'aurait dit — le numéro s'enregistrait, l'écran
   * l'affichait, et seul WhatsApp aurait bronché, des semaines plus tard.
   *
   * ⚠️ ET CE N'EST PAS UN CAS D'ÉCOLE : on colle un numéro reçu par
   * WhatsApp ou par e-mail, et il arrive avec son indicatif. C'est même le
   * seul endroit d'où un numéro international arrive aujourd'hui.
   *
   * 🧭 Le déroulant n'est donc pas un préfixe qu'on ajoute, c'est un défaut
   * qu'on applique — à ce qui n'en a pas.
   */
  if (t.startsWith('+') || /^00\d/.test(t)) {
    const chiffres = (t.startsWith('+') ? t.slice(1) : t.slice(2)).replace(/\D/g, '')
    return chiffres ? `+${chiffres}` : ''
  }
  const n = t.replace(/\D/g, '').replace(/^0+/, '')
  return n ? `+${indicatif}${n}` : ''
}

/**
 * LE NUMÉRO TEL QU'ON L'ÉCRIT EN BASE.
 *
 * Rend le numéro inchangé s'il porte déjà son indicatif, converti s'il est
 * national et qu'on connaît le pays, **et inchangé sinon**.
 *
 * 🔴 IL NE REFUSE JAMAIS. Bloquer l'enregistrement d'un « 06 90 55 72 38 »
 * parfaitement normal serait hostile : quelqu'un qui note un numéro entre
 * deux portes n'a pas à se battre avec un format. On convertit ce qu'on sait
 * convertir, on garde le reste, et l'écran montre le résultat.
 */
export function normaliserNumero(brut: string, pays: string | null | undefined): string {
  const t = brut.trim()
  if (!t) return t

  // Déjà international : on ne touche à rien, sauf à remplacer `00` par `+`,
  // qui est la même chose écrite à l'ancienne.
  if (t.startsWith('+')) return t
  if (/^00\d/.test(t)) return `+${t.slice(2)}`

  const indicatif = indicatifDe(pays)
  if (!indicatif) return t

  const chiffres = t.replace(/\D/g, '')
  /**
   * ⚠️ LE ZÉRO DE TÊTE EST LA SIGNATURE D'UN NUMÉRO NATIONAL — en France, en
   * Belgique, en Suisse et au Luxembourg. Sans lui, on ne sait pas ce qu'on
   * lit : « 612345678 » peut être un numéro tronqué, un identifiant, ou un
   * numéro étranger sans son `+`. On ne convertit donc que ce qui ressemble
   * vraiment à un numéro national.
   *
   * 🔴 LE CANADA N'A PAS DE ZÉRO DE TÊTE, et c'est pour ça qu'il est traité à
   * part : un numéro nord-américain fait dix chiffres, sans préfixe. Le
   * convertir au même motif transformerait « 4165551234 » en rien du tout.
   */
  if (indicatif === '1') {
    return chiffres.length === 10 ? `+1${chiffres}` : t
  }
  if (!/^0\d{8,}$/.test(chiffres)) return t
  return `+${indicatif}${chiffres.slice(1)}`
}

/**
 * CE QUE `wa.me` ACCEPTE : des chiffres, et rien d'autre.
 *
 * 🔴 Rend `null` pour un numéro national. C'est volontaire : un lien WhatsApp
 * bâti sur « 0690557238 » s'ouvre sur une erreur de numéro, et c'est pire
 * qu'un lien absent — on croit que WhatsApp est cassé.
 */
export function pourWhatsApp(numero: string | null | undefined): string | null {
  const t = (numero ?? '').trim()
  if (!t) return null
  if (t.startsWith('+')) return t.slice(1).replace(/\D/g, '') || null
  if (/^00\d/.test(t)) return t.slice(2).replace(/\D/g, '') || null
  return null
}
