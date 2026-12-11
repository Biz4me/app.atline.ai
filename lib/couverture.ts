/**
 * L'URL DE LA COUVERTURE D'UN MODULE, PAR SON RANG — UNE SEULE SOURCE.
 *
 * 🔴 La couverture est un fichier statique VERSIONNÉ : `/modules/m01.v3.webp`.
 * Le `.v3` est du cache-busting (cf. `couverture.tsx` : un fichier public dont
 * on change le contenu sans changer le nom n'est pas déployé, il est proposé).
 * Ce numéro de version vivait EN DUR dans le carrousel ; l'API publique en a
 * besoin aussi. Deux copies du même `.v3` finiraient par diverger le jour d'un
 * `.v4` — exactement la faute que `couverture.tsx` met en garde. On l'écrit ICI
 * une fois, lu par le carrousel (web) ET par l'index public (RN, embed…).
 *
 * ⚠️ FICHIER PUR (aucun import serveur) : un client (`carrousel-couvertures.tsx`)
 * peut l'importer sans tirer `db`. Et l'URL est RELATIVE : le client préfixe sa
 * base, rien n'est gravé au domaine (l'adresse suit la bascule).
 */
export const couvertureModule = (numero: number): string =>
  `/modules/m${String(numero).padStart(2, '0')}.v3.webp`

/**
 * L'URL DE LA SCÈNE PAYSAGE D'UN MODULE — le bandeau large du parcours RN.
 *
 * 🔴 Même logique versionnée que la couverture : un fichier statique
 * `/modules/m01.paysage.v1.webp`, dont on bumpe le `.vN` le jour où on
 * régénère la scène (sinon un cache sert l'ancienne, cf. `couverture.tsx`).
 * Écrite ICI une fois, lue par l'index public. Format paysage ~2,5:1, titre
 * overlayé sur le coin haut-gauche sombre.
 */
export const scenePaysage = (numero: number): string =>
  `/modules/m${String(numero).padStart(2, '0')}.paysage.v1.webp`
