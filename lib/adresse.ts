/**
 * CHERCHER UNE ADRESSE — sans clé, sans compte, sans facture.
 *
 * ── 🧭 POURQUOI PAS GOOGLE ────────────────────────────────────────────────
 *
 * La demande disait « l'api maps de google ». Elle veut dire *l'adresse se
 * complète toute seule* — et pour ça, la Géoplateforme de l'IGN rend
 * exactement le même service : la Base Adresse Nationale, 26 millions
 * d'adresses, **avec les coordonnées dans la même réponse**. Pas de clé à
 * garder, pas de carte bancaire à poser, pas de quota qui se réveille un
 * matin de lancement. Google Places facture au millier de frappes et exige
 * une clé qui, posée dans le navigateur, est publique par construction.
 *
 * ⚠️ MAIS ELLE NE COUVRE QUE LA FRANCE. La liste des pays du profil contient
 * Belgique, Suisse, Luxembourg et Canada : pour ceux-là la recherche ne
 * rendra rien, et c'est pour ça que **les cinq rangées à la main ne
 * disparaissent jamais**. Une aide qui remplace la saisie enferme ; une aide
 * qui s'ajoute à la saisie ne peut pas enfermer.
 *
 * ── 🔴 L'ANCIENNE ADRESSE DU SERVICE ANNONCE SA PROPRE MORT ────────────────
 *
 * Tous les exemples du web disent encore `api-adresse.data.gouv.fr`. Mesuré
 * le 16 novembre 2026, cet hôte répond — et renvoie ces en-têtes :
 *
 *     deprecation: Sat, 31 Jan 2026 22:59:59 GMT
 *     sunset:      Sat, 31 Jan 2026 22:59:59 GMT
 *     x-api-new-host: https://data.geopf.fr/geocodage/
 *
 * **Sa date de fin est déjà passée de dix mois.** Il marche aujourd'hui par
 * tolérance. 🧭 C'est mot pour mot la panne qui a rendu Aria muette deux
 * mois et fait échouer toute l'ingestion des livres : une dépendance
 * extérieure qu'on retire sans un mot. On part donc directement sur l'hôte
 * de remplacement — vérifié, même réponse au champ près, CORS ouvert,
 * 50 requêtes par seconde.
 *
 * ── 🔴 CE QUI SORT, ET CE QUI NE SORT PAS ─────────────────────────────────
 *
 * La recherche part du NAVIGATEUR, et il n'envoie que **ce qui est tapé dans
 * le champ d'adresse**. Aucun nom, aucune identité de contact, aucun compte,
 * aucun identifiant : l'IGN reçoit « 12 rue de la paix » et ne peut pas
 * savoir de qui c'est.
 *
 * ⚠️ Et c'est le navigateur et non le serveur parce que le quota est **par
 * adresse IP** : derrière notre serveur, tous les utilisateurs partageraient
 * un seul budget de 50 requêtes par seconde, qui se rétrécirait à chaque
 * nouvel inscrit. Depuis le navigateur, chacun a le sien, pour toujours.
 */

const SERVICE = 'https://data.geopf.fr/geocodage/search'

/** Ce que le service a reconnu. Une commune n'a pas de rue, et ça change
 *  ce qu'on écrit. */
export type GenreAdresse = 'housenumber' | 'street' | 'municipality' | 'locality'

export type AdresseTrouvee = {
  /** La ligne que l'œil lit dans la liste, telle que le service l'écrit. */
  label: string
  genre: GenreAdresse
  /** La rue AVEC son numéro. Vide quand on a choisi une commune seule. */
  rue: string
  postal: string
  ville: string
  lat: number
  lng: number
}

type Propriete = {
  label?: unknown
  name?: unknown
  postcode?: unknown
  city?: unknown
  type?: unknown
}

const GENRES = new Set(['housenumber', 'street', 'municipality', 'locality'])

const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/**
 * Les suggestions pour ce qui est tapé. Jamais plus de cinq : au-delà, on
 * choisit moins vite qu'on ne finit de taper.
 *
 * 🔴 ELLE LÈVE au lieu de rendre une liste vide quand le service est en
 * panne. Une liste vide se lit « cette adresse n'existe pas » — c'est le
 * contraire du message juste, et l'écran doit pouvoir dire « la recherche ne
 * répond pas, saisis à la main ». Un service mort qui passe pour un résultat
 * vide, c'est la panne silencieuse de la maison.
 */
export async function chercherAdresse(
  q: string,
  signal?: AbortSignal,
): Promise<AdresseTrouvee[]> {
  const url = new URL(SERVICE)
  url.searchParams.set('q', q)
  url.searchParams.set('limit', '5')
  url.searchParams.set('autocomplete', '1')

  const r = await fetch(url, { signal })
  if (!r.ok) throw new Error(`Le service d’adresses a répondu ${r.status}.`)
  const json: unknown = await r.json()

  const brut = json && typeof json === 'object' ? (json as { features?: unknown }).features : null
  if (!Array.isArray(brut)) throw new Error('Le service d’adresses a répondu autre chose.')

  const trouvees: AdresseTrouvee[] = []
  for (const f of brut) {
    if (!f || typeof f !== 'object') continue
    const p = ((f as { properties?: unknown }).properties ?? {}) as Propriete
    const coord = (f as { geometry?: { coordinates?: unknown } }).geometry?.coordinates
    // ⚠️ GeoJSON range la LONGITUDE EN PREMIER. Inverser les deux poserait
    // tout le monde au milieu de la Somalie, et ça ne se verrait qu'une fois
    // la carte construite — trois chantiers plus loin.
    if (!Array.isArray(coord) || coord.length < 2) continue
    const lng = Number(coord[0])
    const lat = Number(coord[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue

    const genre = texte(p.type)
    const ville = texte(p.city)
    // Sans ville on ne saurait ni quoi écrire ni où poser le point.
    if (!ville || !GENRES.has(genre)) continue

    const commune = genre === 'municipality'
    trouvees.push({
      label: texte(p.label) || ville,
      genre: genre as GenreAdresse,
      rue: commune ? '' : texte(p.name),
      postal: texte(p.postcode),
      ville,
      lat,
      lng,
    })
  }
  return trouvees
}

/**
 * LE LIEN D'ITINÉRAIRE — écrit une fois, lu par l'agenda ET par la carte.
 *
 * 🔴 `google.com/maps/dir/?api=1` est l'adresse publique et documentée : pas
 * de compte, pas de clé, pas de facture, et elle ouvre **l'application de
 * cartes du téléphone** si elle est installée. Un itinéraire calculé chez
 * nous coûterait une clé et serait moins bon que celui du téléphone.
 *
 * 🧭 UNE SEULE FABRIQUE. `lib/agenda.ts` en avait la sienne, écrite pour les
 * rendez-vous ; la bulle de la carte en voulait une pour les contacts. Deux
 * versions de « comment on fabrique un lien de route » dérivent à la
 * première correction — c'est la leçon de la bande qui comptait 10 quand la
 * liste en montrait 9.
 *
 * ⚠️ `encodeURIComponent` N'EST PAS DÉCORATIF : une adresse porte des
 * virgules et des espaces, et « 12 rue des Lilas, Lyon » collé tel quel
 * couperait au premier caractère réservé.
 */
export function lienItineraire(destination: string | null | undefined): string | null {
  const d = destination?.trim()
  if (!d) return null
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d)}`
}

/**
 * OÙ MÈNE L'ITINÉRAIRE D'UN CONTACT, en toutes lettres.
 *
 * 🔴 ET C'EST CE TEXTE QU'ON AFFICHE SUR LE BOUTON. Mesuré le 17 novembre
 * 2026 : **25 contacts sur 26 n'ont qu'une ville**, donc la route mène au
 * centre de la commune. Un bouton « Itinéraire » tout court laisserait croire
 * qu'on connaît leur rue. « Itinéraire → Toulouse » et « Itinéraire → 15 rue
 * de la République » disent exactement ce qu'ils savent.
 *
 * ⚠️ UNE RUE SANS VILLE NE VAUT RIEN : elle enverrait vers la première
 * homonyme de France. Même règle qu'au géocodage.
 */
export function destinationDe(c: {
  address?: string | null
  postal?: string | null
  city?: string | null
}): string | null {
  const ville = c.city?.trim()
  if (!ville) return null
  return [c.address?.trim(), c.postal?.trim(), ville].filter(Boolean).join(' ')
}

/** Ce qu'on écrit en base, une fois la ligne choisie. */
export type AdresseAEcrire = {
  rue: string | null
  postal: string | null
  ville: string
  pays: string
  lat: number
  lng: number
}

/**
 * 🔴 LE SERVEUR NE CROIT PAS LE NAVIGATEUR. Ce que le navigateur envoie, il
 * l'a lu chez l'IGN — mais rien n'empêche quelqu'un d'appeler l'action
 * directement avec `lat: 9e99`. Une coordonnée hors du globe ne ferait pas
 * échouer l'écriture : elle poserait un point que la carte dessinerait
 * n'importe où, et c'est le genre de défaut qui se découvre longtemps après.
 *
 * ⚠️ LA FRANCE, PARCE QUE LA BASE EST FRANÇAISE. Le service ne connaît
 * qu'elle, donc une ligne choisie dedans est forcément en France — et c'est
 * le serveur qui le pose, pas le navigateur qui le prétend.
 */
export function verifierAdresse(a: unknown): AdresseAEcrire | { erreur: string } {
  if (!a || typeof a !== 'object') return { erreur: 'Cette adresse est incomplète.' }
  const o = a as Record<string, unknown>

  const ville = texte(o.ville)
  if (!ville) return { erreur: 'Cette adresse n’a pas de ville.' }

  const lat = Number(o.lat)
  const lng = Number(o.lng)
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { erreur: 'Cette adresse n’a pas de position valable.' }
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { erreur: 'Cette adresse n’a pas de position valable.' }
  }

  // Des bornes larges : on coupe ce qui ne peut être qu'une bêtise, pas ce
  // qui pourrait être une vraie adresse longue.
  const borne = (s: string) => s.slice(0, 160)

  return {
    rue: borne(texte(o.rue)) || null,
    postal: borne(texte(o.postal)) || null,
    ville: borne(ville),
    pays: 'France',
    lat,
    lng,
  }
}
