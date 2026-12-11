import { formationPublique } from '@/lib/module'

/**
 * LA FORMATION, EN LECTURE PUBLIQUE — le 1ᵉʳ service de plateforme (28 nov. 2026).
 *
 * 🧭 POURQUOI UNE API, ET PAS UN ÉCRAN : une app RN (ou un embed, un partenaire,
 * un 2ᵉ produit) ne peut pas lire les composants serveur de V2 ni la base en
 * direct. Elle consomme CE contrat : la STRUCTURE des modules et leçons, du
 * CONTENU sans état utilisateur.
 *
 * 🔴 PUBLIC ET PAR RANG, comme la route audio voisine : `formationPublique` ne
 * rend que le publié, `numero` au lieu d'identifiant. Aucune porte vers les
 * leçons en brouillon ni vers un id de base.
 *
 * ⚠️ Les URL audio qu'elle renvoie sont RELATIVES (`/api/public/audio/…`) : le
 * client préfixe sa base, donc rien n'est gravé au domaine (il suivra la
 * bascule). `force-dynamic` : une leçon dépubliée disparaît tout de suite.
 */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  const modules = await formationPublique()
  return Response.json({ modules })
}
