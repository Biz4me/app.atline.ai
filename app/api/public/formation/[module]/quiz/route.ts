import { rangDuSegment } from '@/lib/module'
import { quizPubliqueDe } from '@/lib/quiz'

/**
 * ── 🔴 LE QUIZ D'UN MODULE, VUE PUBLIQUE — POUR L'AUTO-CONTRÔLE RN ─────────
 *
 * `GET /api/public/formation/[module]/quiz` → les questions du quiz du module
 * (question, options, indice de la bonne, explication). SANS état utilisateur
 * (note, « réussi », reprise = la progression, derrière l'auth, plus tard).
 *
 * 🧭 Le segment STATIQUE `quiz` prime sur le segment dynamique `[lecon]` voisin
 * en routage Next : `/1/quiz` arrive ici, `/1/2` arrive sur le contenu de leçon.
 * On résout par RANG (jamais un id), même contrat que les routes voisines.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_requete: Request, { params }: { params: Promise<{ module: string }> }) {
  const { module: segModule } = await params
  const nModule = rangDuSegment(segModule)
  if (nModule === null) return new Response('adresse illisible', { status: 404 })

  const quiz = await quizPubliqueDe(nModule)
  if (!quiz) return new Response('quiz introuvable', { status: 404 })

  return Response.json({ quiz })
}
