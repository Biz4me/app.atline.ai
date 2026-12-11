import { leconPubliqueDe, rangDuSegment } from '@/lib/module'
import { servirAudio } from '@/lib/audio-lecon'

/**
 * L'AUDIO D'UNE LEÇON PARTAGÉE, POUR QUELQU'UN QUI N'A PAS DE COMPTE.
 *
 * ── 🔴 POURQUOI UNE SECONDE PORTE, ET PAS UN TROU DANS LA PREMIÈRE ─────────
 *
 * Il aurait suffi d'ajouter `/api/lecon/` à `API_PUBLIQUE` pour que la page
 * partagée entende son audio. **Ça aurait ouvert les soixante-et-onze
 * leçons** : l'adresse porte l'identifiant de la leçon, et qui en a une les a
 * toutes dès qu'il sait en fabriquer une autre.
 *
 * 🧭 CETTE ROUTE NE SAIT PAS LIRE UN IDENTIFIANT. Elle ne comprend que le
 * couple de RANGS — module 2, leçon 1 — exactement celui de l'adresse
 * publique. Elle ne peut donc servir que ce qu'une page publique montre déjà.
 *
 * ⚠️ ET ELLE RÉSOUT PAR LE MÊME CHEMIN QUE LA PAGE, `leconPubliqueDe` : si
 * une leçon cesse d'être publiée, elle disparaît des deux d'un coup. Deux
 * résolutions séparées auraient fini par ne plus dire la même chose.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  requete: Request,
  { params }: { params: Promise<{ module: string; lecon: string; voix: string }> },
) {
  const { module: segModule, lecon: segLecon, voix } = await params
  const nModule = rangDuSegment(segModule)
  const nLecon = rangDuSegment(segLecon)
  if (nModule === null || nLecon === null) return new Response('adresse illisible', { status: 404 })

  const l = await leconPubliqueDe(nModule, nLecon)
  if (!l) return new Response('leçon introuvable', { status: 404 })

  return servirAudio(requete, l.id, voix)
}
