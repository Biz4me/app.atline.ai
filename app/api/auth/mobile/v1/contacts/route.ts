import { NextResponse } from "next/server"
import { userIdFromBearer } from "@/lib/auth-mobile"
import { contactsMobile, unContactMobile } from "@/lib/mobile-contacts"
import { appliquerChampContact } from "@/lib/contact-io"
import { importerDepuisTelephone } from "@/lib/import-telephone"

/**
 * LES CONTACTS DU DISTRIBUTEUR, POUR LE MOBILE.
 *
 * GET   — la liste GRASSE (même source que le web, cf. `lib/mobile-contacts.ts`).
 * PATCH — écrit UN champ d'un contact et renvoie le contact ré-hydraté (format
 *         Gens), pour que le mobile rafraîchisse son cache sans tout recharger.
 * POST  — IMPORTE en masse les contacts du carnet du téléphone (prospects
 *         nouveaux, source IMPORT), en dédupliquant côté serveur, cf.
 *         `lib/import-telephone.ts`. Renvoie { crees, ignores } ; le mobile
 *         recharge ensuite son carnet.
 *
 * 🔴 L'ÉCRITURE PASSE PAR `appliquerChampContact` (champ à champ) et
 * `importerDepuisTelephone` (import en lot) — des chemins partagés/éprouvés, la
 * validation écrite une fois. Surface versionnée `/v1`. Authentifié au Bearer.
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

/**
 * IMPORT EN MASSE depuis le carnet du téléphone. Le corps porte `contacts`, une
 * liste {prenom, nom, phone, email}. On NORMALISE l'entrée (champs = chaînes), le
 * reste (dédup, création, plafond) vit dans `importerDepuisTelephone`.
 */
export async function POST(req: Request) {
  const userId = await userIdFromBearer(req)
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const body = (await req.json().catch(() => null)) as { contacts?: unknown } | null
  if (!Array.isArray(body?.contacts)) {
    return NextResponse.json({ error: "Liste de contacts attendue." }, { status: 400 })
  }

  const entrees = body.contacts.slice(0, 1000).map((c) => {
    const o = (c ?? {}) as Record<string, unknown>
    return {
      prenom: typeof o.prenom === "string" ? o.prenom : "",
      nom: typeof o.nom === "string" ? o.nom : "",
      phone: typeof o.phone === "string" ? o.phone : "",
      email: typeof o.email === "string" ? o.email : "",
    }
  })

  const r = await importerDepuisTelephone(userId, entrees)
  if (!r.ok) return NextResponse.json({ error: r.erreur }, { status: 400 })
  return NextResponse.json({ crees: r.crees, ignores: r.ignores }, { status: 201 })
}
