import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { publierTexte, publierPhotos, normUrlPost, type NatureProfil, type ResultatPublication } from "@/lib/upload-post"
import { db } from "@/lib/db"
import { saveUpload } from "@/lib/storage"

/**
 * Garde l'image publiée pour pouvoir la réafficher en « Aperçu » (l'historique
 * Upload-Post ne nous rend pas le média). Best-effort : une erreur ici n'empêche
 * JAMAIS la publication — on log et on continue. Une ligne par réseau publié avec
 * succès (clé = URL du post normalisée), toutes pointant sur le même fichier gardé.
 */
async function garderImage(userId: string, file: File | undefined, resultat: ResultatPublication) {
  try {
    if (!file) return
    const succes = Object.entries(resultat.results).filter(([, r]) => r?.success && typeof r.url === "string" && r.url)
    if (succes.length === 0) return
    const { relPath, format } = await saveUpload(userId, file)
    await db.socialMediaStore.createMany({
      data: succes.map(([platform, r]) => ({ userId, platform, postUrl: normUrlPost(r.url as string), mediaPath: relPath, format })),
      skipDuplicates: true,
    })
  } catch (e) {
    console.error("[social/publish] image non gardee:", e instanceof Error ? e.message : String(e))
  }
}

/**
 * PUBLIER UN POST sur l'ESPACE visé (`nature` : perso/offre/partenaire, défaut offre).
 *
 * Trois formes, une seule route :
 *  - multipart/form-data : `texte?`, `plateformes` (JSON), `nature?`, `photos` (fichiers)
 *    → post PHOTO. Le mobile envoie l'image choisie sur le device.
 *  - JSON { texte?, plateformes[], nature?, photos[] } avec `photos` = URLs https
 *    → post PHOTO par URL (test, ou image déjà hébergée).
 *  - JSON { texte, plateformes[], nature? } sans photo → post TEXTE (exclut IG/TikTok/
 *    YouTube côté Upload-Post).
 * Renvoie le résultat PAR réseau (success + url) et le quota.
 */

const natureDe = (v: unknown): NatureProfil => (v === "perso" || v === "partenaire" ? v : "offre")
const listeStr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((p): p is string => typeof p === "string") : [])

export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const ct = req.headers.get("content-type") ?? ""

  // ── PHOTO en multipart (fichiers depuis le device) ──
  if (ct.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null)
    if (!form) return NextResponse.json({ error: "Requête invalide." }, { status: 400 })
    const texte = ((form.get("texte") as string | null) ?? "").trim()
    const nature = natureDe(form.get("nature"))
    let plateformes: string[] = []
    try {
      plateformes = listeStr(JSON.parse((form.get("plateformes") as string) || "[]"))
    } catch {
      plateformes = []
    }
    const images = form.getAll("photos").filter((f): f is File => f instanceof File)
    if (plateformes.length === 0) return NextResponse.json({ error: "Choisis au moins un réseau." }, { status: 400 })
    if (images.length === 0) return NextResponse.json({ error: "Ajoute au moins une image." }, { status: 400 })
    try {
      const resultat = await publierPhotos(userId, texte, plateformes, images, nature)
      await garderImage(userId, images[0], resultat)
      return NextResponse.json(resultat)
    } catch (e) {
      console.error("[social/publish] échec photo:", e instanceof Error ? e.message : String(e))
      return NextResponse.json({ error: "Publication impossible pour le moment." }, { status: 502 })
    }
  }

  // ── JSON : texte, ou photo(s) par URL ──
  const body = (await req.json().catch(() => null)) as
    | { texte?: string; plateformes?: unknown; nature?: unknown; photos?: unknown }
    | null
  const texte = typeof body?.texte === "string" ? body.texte.trim() : ""
  const plateformes = listeStr(body?.plateformes)
  const nature = natureDe(body?.nature)
  const photos = listeStr(body?.photos) // URLs https

  if (plateformes.length === 0) return NextResponse.json({ error: "Choisis au moins un réseau." }, { status: 400 })

  try {
    if (photos.length > 0) return NextResponse.json(await publierPhotos(userId, texte, plateformes, photos, nature))
    if (!texte) return NextResponse.json({ error: "Le texte est vide." }, { status: 400 })
    return NextResponse.json(await publierTexte(userId, texte, plateformes, nature))
  } catch (e) {
    console.error("[social/publish] échec JSON:", e instanceof Error ? e.message : String(e))
    return NextResponse.json({ error: "Publication impossible pour le moment." }, { status: 502 })
  }
}
