import { createReadStream, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { Readable } from 'node:stream'
import { db } from '@/lib/db'

/**
 * SERVIR LE FICHIER AUDIO D'UNE LEÇON, par morceaux.
 *
 * ── 🔴 POURQUOI CE FICHIER EXISTE (23 novembre 2026) ───────────────────────
 *
 * Tout ceci vivait dans la route `/api/lecon/[lessonId]/audio/[voix]`. Le
 * partage public d'une leçon demande une SECONDE porte — une qui ne donne
 * accès qu'à la leçon partagée, et pas aux soixante-dix autres.
 *
 * 🧭 ET DEUX PORTES NE DOIVENT PAS AVOIR DEUX MÉCANIQUES. Le découpage en
 * plages d'octets, c'est ce qui permet d'avancer dans un son de huit minutes
 * sans le télécharger en entier : recopié, il dériverait, et c'est la moitié
 * du lecteur qui tomberait d'un côté sans qu'on le voie de l'autre.
 *
 * ⚠️ CE FICHIER NE DÉCIDE DE RIEN. Il ne sait pas qui appelle ni si l'appel
 * est permis : **c'est l'affaire de chaque route**. L'une exige une session,
 * l'autre résout une leçon publique. Mélanger les deux ici reviendrait à
 * cacher la garde dans la plomberie.
 */
const DOSSIER = process.env.MEDIAS_LECONS || '/opt/atline/medias/lecons'
export const VOIX = new Set(['dorian', 'solene'])

export async function servirAudio(requete: Request, lessonId: string, voix: string) {
  if (!VOIX.has(voix)) return new Response('voix inconnue', { status: 404 })

  const ligne = await db.leconAudio.findUnique({
    where: { lessonId_voix: { lessonId, voix } },
    select: { fichier: true, octets: true },
  })
  if (!ligne) return new Response('pas d’audio pour cette leçon', { status: 404 })

  const chemin = join(DOSSIER, basename(ligne.fichier))
  let taille: number
  try {
    taille = statSync(chemin).size
  } catch {
    // La ligne existe mais le fichier a disparu : on le dit, plutôt que de
    // laisser le lecteur tourner dans le vide.
    return new Response('fichier absent du disque', { status: 410 })
  }

  const entetes: Record<string, string> = {
    'Content-Type': 'audio/mpeg',
    'Accept-Ranges': 'bytes',
    // L'URL porte l'empreinte du texte source : un fichier donné ne change
    // jamais, donc on peut le garder sans limite.
    'Cache-Control': 'public, max-age=31536000, immutable',
  }

  const demande = requete.headers.get('range')
  if (!demande) {
    const flux = createReadStream(chemin)
    return new Response(Readable.toWeb(flux) as ReadableStream, {
      headers: { ...entetes, 'Content-Length': String(taille) },
    })
  }

  const trouve = /bytes=(\d*)-(\d*)/.exec(demande)
  if (!trouve) {
    return new Response('range illisible', {
      status: 416,
      headers: { 'Content-Range': `bytes */${taille}` },
    })
  }
  const debut = trouve[1] ? Number(trouve[1]) : 0
  const fin = trouve[2] ? Math.min(Number(trouve[2]), taille - 1) : taille - 1
  if (!Number.isFinite(debut) || debut >= taille || fin < debut) {
    return new Response('range hors limites', {
      status: 416,
      headers: { 'Content-Range': `bytes */${taille}` },
    })
  }

  const flux = createReadStream(chemin, { start: debut, end: fin })
  return new Response(Readable.toWeb(flux) as ReadableStream, {
    status: 206,
    headers: {
      ...entetes,
      'Content-Range': `bytes ${debut}-${fin}/${taille}`,
      'Content-Length': String(fin - debut + 1),
    },
  })
}
