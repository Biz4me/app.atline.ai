import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { programmerTexte, programmerPhotos, type NatureProfil } from "@/lib/upload-post"

/**
 * PROGRAMMER UN POST à une date FUTURE (ISO-8601 ; UTC sauf `timezone`) sur l'ESPACE
 * visé (`nature` : perso/offre/partenaire, défaut offre). Même triple forme que /publish :
 *  - multipart : `texte?`, `plateformes` (JSON), `nature?`, `dateIso`, `timezone?`, `photos` (fichiers)
 *  - JSON photo : { texte?, plateformes[], nature?, dateIso, timezone?, photos[] } (URLs https)
 *  - JSON texte : { texte, plateformes[], nature?, dateIso, timezone? }
 * Renvoie le `jobId`.
 */

const natureDe = (v: unknown): NatureProfil => (v === "perso" || v === "partenaire" ? v : "offre")
const listeStr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((p): p is string => typeof p === "string") : [])
const futur = (iso: string): boolean => !!iso && new Date(iso).getTime() > Date.now()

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
    const dateIso = (form.get("dateIso") as string | null) ?? ""
    const timezone = (form.get("timezone") as string | null) ?? undefined
    let plateformes: string[] = []
    try {
      plateformes = listeStr(JSON.parse((form.get("plateformes") as string) || "[]"))
    } catch {
      plateformes = []
    }
    const images = form.getAll("photos").filter((f): f is File => f instanceof File)
    if (plateformes.length === 0) return NextResponse.json({ error: "Choisis au moins un réseau." }, { status: 400 })
    if (images.length === 0) return NextResponse.json({ error: "Ajoute au moins une image." }, { status: 400 })
    if (!futur(dateIso)) return NextResponse.json({ error: "Choisis une date future." }, { status: 400 })
    try {
      return NextResponse.json(await programmerPhotos(userId, texte, plateformes, images, dateIso, timezone, nature))
    } catch {
      return NextResponse.json({ error: "Programmation impossible pour le moment." }, { status: 502 })
    }
  }

  // ── JSON : texte, ou photo(s) par URL ──
  const body = (await req.json().catch(() => null)) as
    | { texte?: string; plateformes?: unknown; nature?: unknown; photos?: unknown; dateIso?: string; timezone?: string }
    | null
  const texte = typeof body?.texte === "string" ? body.texte.trim() : ""
  const plateformes = listeStr(body?.plateformes)
  const nature = natureDe(body?.nature)
  const photos = listeStr(body?.photos)
  const dateIso = typeof body?.dateIso === "string" ? body.dateIso : ""
  const timezone = typeof body?.timezone === "string" ? body.timezone : undefined

  if (plateformes.length === 0) return NextResponse.json({ error: "Choisis au moins un réseau." }, { status: 400 })
  if (!futur(dateIso)) return NextResponse.json({ error: "Choisis une date future." }, { status: 400 })

  try {
    if (photos.length > 0) return NextResponse.json(await programmerPhotos(userId, texte, plateformes, photos, dateIso, timezone, nature))
    if (!texte) return NextResponse.json({ error: "Le texte est vide." }, { status: 400 })
    return NextResponse.json(await programmerTexte(userId, texte, plateformes, dateIso, timezone, nature))
  } catch {
    return NextResponse.json({ error: "Programmation impossible pour le moment." }, { status: 502 })
  }
}
