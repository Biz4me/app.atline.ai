import { leconPubliqueDe, lienPublicLecon, rangDuSegment } from '@/lib/module'

/**
 * ── 🔴 LE CONTENU D'UNE LEÇON, VUE PUBLIQUE — POUR LA LISEUSE ──────────────
 *
 * L'index `/api/public/formation` donne la STRUCTURE (titres, durées, audio) ;
 * cette route-ci donne le TEXTE DE LECTURE d'UNE leçon, pour la liseuse du
 * client RN (et de tout autre consommateur). On sépare exprès : l'index reste
 * léger pour la liste d'Apprendre, le texte ne voyage qu'à l'ouverture.
 *
 * 🧭 ELLE NE SAIT PAS LIRE UN IDENTIFIANT — comme la route audio voisine, elle
 * ne comprend que le couple de RANGS (module 2, leçon 1) et résout par le MÊME
 * chemin que les pages web publiques, `leconPubliqueDe` : publié seulement,
 * `kind: 'LESSON'`, le quiz hors du compte. Une leçon dépubliée disparaît des
 * deux d'un coup. Rendre un id ouvrirait les 71 leçons d'un coup.
 *
 * ⚠️ Le CONTENU est DÉJÀ public et intentionnel : c'est ce que les pages
 * `/lecon/...` montrent sans connexion (le SEO voulu). Cette route sert le même
 * texte au client RN, aucune nouvelle exposition. On ne renvoie PAS l'`id` de
 * base (comme l'index), et les URL audio sont RELATIVES (le client préfixe sa
 * base — rien n'est gravé au domaine, l'adresse suit la bascule).
 *
 * ⚠️ `blocs` = le texte déjà traduit de BlockNote en blocs propres par
 * `enBlocs` (emojis retirés) : la liseuse n'a jamais à connaître la forme base.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  _requete: Request,
  { params }: { params: Promise<{ module: string; lecon: string }> },
) {
  const { module: segModule, lecon: segLecon } = await params
  const nModule = rangDuSegment(segModule)
  const nLecon = rangDuSegment(segLecon)
  if (nModule === null || nLecon === null) return new Response('adresse illisible', { status: 404 })

  const l = await leconPubliqueDe(nModule, nLecon)
  if (!l) return new Response('leçon introuvable', { status: 404 })

  // URL audio relatives, construites comme dans l'index (même contrat).
  const audio: Record<string, string> = {}
  for (const v of l.voix) audio[v] = `/api/public/audio/${l.moduleNumero}/${l.numero}/${v}`

  // 🔴 On énonce les champs publics un par un : pas d'`id` de base qui fuit, et
  // le contrat de la route se lit d'un coup d'œil.
  return Response.json({
    lecon: {
      numero: l.numero,
      surCombien: l.surCombien,
      titre: l.titre,
      intro: l.intro,
      resume: l.resume,
      blocs: l.blocs,
      moduleNumero: l.moduleNumero,
      moduleTitre: l.moduleTitre,
      moduleDescription: l.moduleDescription,
      voix: l.voix,
      audio,
      // 🔴 Le lien PUBLIC canonique de la leçon (page SEO `/lecon/...`), pour le
      // partage depuis l'app RN. Relatif : le client préfixe sa base. Calculé par
      // `lienPublicLecon`, la MÊME source que les pages web — jamais recomposé.
      lienPublic: lienPublicLecon(l),
    },
  })
}
