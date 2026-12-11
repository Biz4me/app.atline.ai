import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { leconPubliqueDe } from '@/lib/module'

/**
 * LES HORODATAGES PAR PHRASE D'UNE LEÇON — le « karaoké » exact de la liseuse.
 *
 * 🔴 UNE LISTE `[[début, fin], …]`, UNE PAIRE PAR PHRASE DU CORPS, dans l'ordre
 * des `data-phrase` que `corps-lecon.tsx` pose. Le surligneur cherche la phrase
 * dont l'intervalle contient la position de la voix — exact, pauses comprises,
 * là où le prorata dérivait (voir `surligner-phrase.tsx`).
 *
 * 🧭 PRODUIT HORS LIGNE par forced-alignment (aeneas) sur l'audio FINAL, car la
 * chaîne `atempo` + « respirer » invalide les timestamps bruts de Cartesia. Les
 * fichiers vivent avec les MP3 (`MEDIAS_LECONS/timings/`), PAS dans git : ce
 * sont des données générées, comme l'audio.
 *
 * ⚠️ RÉSOLU PAR RANG, voix Dorian d'abord. Absent → 404 : le surligneur retombe
 * alors sur le prorata, donc une leçon pas encore alignée marche quand même.
 */
const DOSSIER = process.env.MEDIAS_LECONS || '/opt/atline/medias/lecons'
const VOIX = new Set(['dorian', 'solene'])
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  req: Request,
  { params }: { params: Promise<{ module: string; lecon: string }> },
) {
  const { module, lecon } = await params
  // 🔴 LA VOIX : Dorian et Solène n'ont ni la même durée ni le même rythme,
  // donc chacune a ses propres horodatages. Dorian par défaut (voix de départ).
  const voix = new URL(req.url).searchParams.get('voix') ?? 'dorian'
  if (!VOIX.has(voix)) {
    return new Response('[]', { status: 404, headers: { 'Content-Type': 'application/json' } })
  }
  const nM = Number(module)
  const nL = Number(lecon)
  if (!Number.isInteger(nM) || !Number.isInteger(nL)) {
    return new Response('[]', { status: 404, headers: { 'Content-Type': 'application/json' } })
  }
  // 🔴 On résout le lessonId par le RANG, comme l'audio public : le fichier de
  // timings est nommé par lessonId, à côté de son MP3.
  const l = await leconPubliqueDe(nM, nL)
  if (!l) {
    return new Response('[]', { status: 404, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const data = await readFile(join(DOSSIER, 'timings', `${l.id}-${voix}.json`), 'utf-8')
    return new Response(data, {
      headers: {
        'Content-Type': 'application/json',
        // Les timings peuvent être re-alignés : cache court, pas immuable.
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch {
    return new Response('[]', { status: 404, headers: { 'Content-Type': 'application/json' } })
  }
}
