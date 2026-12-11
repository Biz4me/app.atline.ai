import { gensDe } from "./gens"
import { db } from "./db"
import { jourDuFuseau } from "./temps"

/**
 * LES CONTACTS AU FORMAT DU MOBILE — la liste GRASSE, calculée en un endroit.
 *
 * 🔴 UNE SEULE FORME, lue par le GET (toute la liste) ET le PATCH (le contact
 * qu'on vient d'écrire, renvoyé pour rafraîchir le cache mobile sans recharger
 * tout le carnet). Écrite deux fois, elle divergerait — un champ ajouté au GET,
 * oublié au PATCH, et l'écran afficherait l'ancienne valeur après un
 * enregistrement « réussi ».
 *
 * 🧭 MÊME SOURCE QUE LE WEB. `gensDe(userId)` calcule l'affichage (libellé
 * d'étape, « Le Prochain Pas », jours d'attente, profil, marché) — la liste et
 * la fiche ne peuvent pas se contredire. On y ajoute les colonnes BRUTES que
 * seul l'onglet Infos relit, par une requête légère fusionnée par id.
 *
 * Le type REND EXACTEMENT le `Gens` du mobile (`apps/mobile/src/data/gens-demo.ts`) :
 * le jour de l'auth, l'écran ne change pas d'une ligne, il remplace le carnet de démo.
 */
export type ContactMobile = {
  id: string
  prenom: string
  nom: string
  initiales: string
  profil: "rouge" | "vert" | "bleu" | "jaune" | null
  segment: "prospect" | "client" | "partenaire"
  marche: "CHAUD" | "TIEDE" | "FROID" | null
  etiquettes: string[]
  ville: string | null
  etape: string
  etapeCle: string
  quoiMaintenant: string
  joursSansRien: number
  gender: "HOMME" | "FEMME" | null
  source: string
  profession: string
  birthDate: string
  exposures: number
  phone: string
  email: string
  address: string
  address2: string
  postal: string
  country: string
  education: string
  note: string
  // ── Pour la vue CARTE du mobile. Déjà calculés par `gensDe` (même source
  // que le web) : on ne fait que les RELAYER, pas de requête ni de géocodage
  // en plus. `ou` = null quand le contact n'est pas plaçable ; `precise`
  // distingue une rue exacte d'un centre de commune (halo « à la ville près »).
  ou: { lat: number; lng: number; precise: boolean } | null
  rue: string | null
  destination: string | null
}

const segmentDe = (kind: string): "prospect" | "client" | "partenaire" =>
  kind === "CLIENT" ? "client" : kind === "PARTENAIRE" ? "partenaire" : "prospect"

export async function contactsMobile(userId: string): Promise<ContactMobile[]> {
  const [gens, rows] = await Promise.all([
    gensDe(userId),
    db.contact.findMany({
      where: { userId },
      select: {
        id: true, lastName: true, kind: true, gender: true, source: true,
        profession: true, birthDate: true, exposures: true,
        phone: true, email: true, address: true, address2: true,
        postal: true, country: true, education: true, note: true,
      },
    }),
  ])
  const parId = new Map(rows.map((r) => [r.id, r]))

  return gens.map((p) => {
    const r = parId.get(p.id)
    // 🔴 On NE devine JAMAIS le genre : `null` quand la base ne le dit pas (même
    // règle que `ficheDe` — une civilité absente = tournure neutre).
    const genre = r?.gender?.toUpperCase().startsWith("H")
      ? "HOMME"
      : r?.gender
        ? "FEMME"
        : null
    return {
      id: p.id,
      prenom: p.prenom,
      nom: r?.lastName?.trim() || "",
      initiales: p.initiales,
      profil: p.profil,
      segment: segmentDe(r?.kind ?? "PROSPECT"),
      marche: p.marche,
      etiquettes: p.etiquettes,
      ville: p.ville,
      etape: p.etape,
      etapeCle: p.etapeCle ?? "",
      quoiMaintenant: p.quoiMaintenant,
      joursSansRien: p.joursSansRien,
      gender: genre,
      source: r?.source ?? "",
      profession: r?.profession ?? "",
      // Rendu dans le fuseau de l'écran (même horloge que l'agenda) : une date
      // stockée à minuit UTC est la veille à Paris une partie de l'année.
      birthDate: r?.birthDate ? jourDuFuseau(r.birthDate) : "",
      exposures: r?.exposures ?? 0,
      phone: r?.phone ?? "",
      email: r?.email ?? "",
      address: r?.address ?? "",
      address2: r?.address2 ?? "",
      postal: r?.postal ?? "",
      country: r?.country ?? "",
      education: r?.education ?? "",
      note: r?.note ?? "",
      // Relayés tels quels depuis `gensDe` (position géocodée + libellés carte).
      ou: p.ou,
      rue: p.rue,
      destination: p.destination,
    }
  })
}

/** Le seul contact `id`, au même format — pour renvoyer ce qu'un PATCH vient d'écrire. */
export async function unContactMobile(userId: string, id: string): Promise<ContactMobile | null> {
  const tous = await contactsMobile(userId)
  return tous.find((c) => c.id === id) ?? null
}
