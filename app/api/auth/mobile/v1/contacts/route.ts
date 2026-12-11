import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { contactsMobile, unContactMobile } from "@/lib/mobile-contacts"
import { appliquerChampContact } from "@/lib/contact-io"

/**
 * LES CONTACTS DU DISTRIBUTEUR, POUR LE MOBILE.
 *
 * GET   — la liste GRASSE (même source que le web, cf. `lib/mobile-contacts.ts`).
 * PATCH — écrit UN champ d'un contact et renvoie le contact ré-hydraté (format
 *         Gens), pour que le mobile rafraîchisse son cache sans tout recharger.
 *
 * 🔴 L'ÉCRITURE PASSE PAR `appliquerChampContact` — le MÊME chemin que l'action
 * serveur du web (`modifierChamp`). Toute la validation est là, écrite une fois.
 * Surface versionnée `/v1`. Authentifié au Bearer.
 */

export async function GET(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const contacts = await contactsMobile(userId)
  return NextResponse.json({ contacts })
}

export async function PATCH(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = (await req.json().catch(() => null)) as { id?: string; cle?: string; valeur?: unknown } | null
  const id = typeof body?.id === "string" ? body.id : ""
  const cle = typeof body?.cle === "string" ? body.cle : ""
  if (!id || !cle) return NextResponse.json({ error: "Requête incomplète (id, cle)." }, { status: 400 })

  // La valeur est toujours une chaîne BRUTE côté écriture (la lib valide et
  // convertit par nature) : liste = la valeur d'option, date = AAAA-MM-JJ,
  // étiquettes = séparées par des virgules, vide = chaîne vide.
  const valeur = body?.valeur == null ? "" : String(body.valeur)

  let r
  try {
    r = await appliquerChampContact(userId, id, cle, valeur)
  } catch {
    // `appliquerChampContact` ne lance que sur un champ inconnu (défaut client).
    return NextResponse.json({ error: "Champ inconnu." }, { status: 400 })
  }
  if (!r.ok) return NextResponse.json({ error: r.erreur }, { status: 422 })

  const contact = await unContactMobile(userId, id)
  if (!contact) return NextResponse.json({ error: "Ce contact est introuvable." }, { status: 404 })
  return NextResponse.json({ contact })
}
