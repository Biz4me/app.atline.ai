import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { db } from "@/lib/db"
import { assurerProfil, comptesConnectes, type NatureProfil, type ReseauConnecte } from "@/lib/upload-post"

/**
 * LES DEUX PROFILS DE CONTENU du distributeur (offre + partenaire).
 *
 * 🔴 Un distributeur gere DEUX profils : son OFFRE (ce qu'il vend — Produit OU
 * Service) et son PARTENAIRE (attirer son equipe), chacun avec son propre jeu de
 * comptes connectes (profil Upload-Post distinct, keye par nature). Le `type` et
 * le `nom` sont des metadonnees Atline (table ContentProfile) ; les reseaux
 * viennent d'Upload-Post.
 *
 * GET  — pour chaque nature : {nature, type, nom, reseaux} si le profil a ete cree
 *        (ligne ContentProfile), sinon `null` (etat « a creer » cote mobile).
 * POST — cree un profil {nature, type?, nom} : la ligne Atline + le profil
 *        Upload-Post correspondant. `type` seulement pour l'offre.
 * Authentifie au Bearer ; la cle Upload-Post reste cote serveur.
 */

const NATURES: NatureProfil[] = ["offre", "partenaire"]

type ProfilContenu = {
  nature: NatureProfil
  type: "produit" | "service" | null
  nom: string
  reseaux: ReseauConnecte[]
}

const typeValide = (t: string | null): "produit" | "service" | null => (t === "produit" || t === "service" ? t : null)

async function lireProfil(userId: string, nature: NatureProfil): Promise<ProfilContenu | null> {
  const row = await db.contentProfile.findUnique({ where: { userId_nature: { userId, nature } } })
  if (!row) return null
  const { reseaux } = await comptesConnectes(userId, nature).catch(() => ({ reseaux: [] as ReseauConnecte[] }))
  return { nature, type: typeValide(row.type), nom: row.nom, reseaux }
}

export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  try {
    const [offre, partenaire] = await Promise.all(NATURES.map((n) => lireProfil(userId, n)))
    return NextResponse.json({ offre, partenaire })
  } catch {
    return NextResponse.json({ error: "Profils indisponibles." }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { nature?: string; type?: string; nom?: string } | null
  const nature: NatureProfil = body?.nature === "partenaire" ? "partenaire" : "offre"
  const type = nature === "offre" ? (body?.type === "service" ? "service" : "produit") : null
  const nom =
    (typeof body?.nom === "string" && body.nom.trim()) ||
    (nature === "partenaire" ? "Mon équipe" : type === "service" ? "Mes services" : "Mes produits")
  try {
    // Le profil Upload-Post d'abord (409 = deja la, OK), puis la metadonnee Atline.
    await assurerProfil(userId, nature)
    const row = await db.contentProfile.upsert({
      where: { userId_nature: { userId, nature } },
      create: { userId, nature, type, nom },
      update: { nom, type },
    })
    const { reseaux } = await comptesConnectes(userId, nature).catch(() => ({ reseaux: [] as ReseauConnecte[] }))
    return NextResponse.json({ profil: { nature, type: typeValide(row.type), nom: row.nom, reseaux } })
  } catch {
    return NextResponse.json({ error: "Création du profil impossible." }, { status: 502 })
  }
}
