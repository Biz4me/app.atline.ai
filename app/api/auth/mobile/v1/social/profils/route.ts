import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { db } from "@/lib/db"
import { assurerProfil, comptesConnectes, supprimerProfil, type NatureProfil, type ReseauConnecte } from "@/lib/upload-post"

/**
 * LES ESPACES DE CONTENU du distributeur — jusqu'a TROIS genres (perso + offre +
 * partenaire), un par nature.
 *
 * 🔴 Un distributeur peut gerer jusqu'a 3 espaces : PERSO (sa vie / lifestyle),
 * OFFRE (ce qu'il vend — Produit OU Service) et PARTENAIRE (attirer son equipe,
 * libelle « Parrainage » cote UI), chacun avec son propre jeu de comptes connectes
 * (profil Upload-Post distinct, keye par nature). Le `type` et le `nom` sont des
 * metadonnees Atline (table ContentProfile, 1 ligne par (userId, nature)) ; les
 * reseaux viennent d'Upload-Post. `@@unique([userId, nature])` = N espaces max.
 *
 * GET  — pour chaque nature : {nature, type, nom, reseaux} si l'espace a ete cree
 *        (ligne ContentProfile), sinon `null` (etat « a creer » cote mobile).
 * POST — cree un espace {nature, type?, nom} : la ligne Atline + le profil
 *        Upload-Post correspondant. `type` seulement pour l'offre.
 * DELETE ?nature= — supprime un espace : la ligne Atline + le profil Upload-Post
 *        (debranche tous ses reseaux). Destructif, nature explicite exigee.
 * Authentifie au Bearer ; la cle Upload-Post reste cote serveur.
 */

const NATURES: NatureProfil[] = ["perso", "offre", "partenaire"]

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
    const [perso, offre, partenaire] = await Promise.all(NATURES.map((n) => lireProfil(userId, n)))
    return NextResponse.json({ perso, offre, partenaire })
  } catch {
    return NextResponse.json({ error: "Profils indisponibles." }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { nature?: string; type?: string; nom?: string } | null
  const nature: NatureProfil = body?.nature === "partenaire" ? "partenaire" : body?.nature === "perso" ? "perso" : "offre"
  const type = nature === "offre" ? (body?.type === "service" ? "service" : "produit") : null
  const nom =
    (typeof body?.nom === "string" && body.nom.trim()) ||
    (nature === "partenaire" ? "Mon équipe" : nature === "perso" ? "Ma vie" : type === "service" ? "Mes services" : "Mes produits")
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

/**
 * DELETE `?nature=perso|offre|partenaire` — SUPPRIME un espace entier : la ligne Atline
 * (source de vérité de l'UI) + le profil Upload-Post (débranche tous ses réseaux). 🔴 On
 * exige une nature EXPLICITE et valide (pas de repli sur « offre ») : c'est destructif.
 * Tolérant si Upload-Post échoue (la métadonnée part quand même). Idempotent.
 */
export async function DELETE(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const n = new URL(req.url).searchParams.get("nature")
  if (n !== "perso" && n !== "offre" && n !== "partenaire")
    return NextResponse.json({ error: "Espace inconnu." }, { status: 400 })
  const nature: NatureProfil = n
  try {
    await db.contentProfile.deleteMany({ where: { userId, nature } })
    await supprimerProfil(userId, nature).catch(() => false)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: "Suppression impossible." }, { status: 502 })
  }
}
