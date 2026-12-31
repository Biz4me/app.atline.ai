import { db } from "@/lib/db"
import { activiteCourante } from "@/lib/mlm/activite"
import type { MlmEvent } from "@prisma/client"

/**
 * LES ÉVÉNEMENTS COMMUNAUTAIRES, CÔTÉ LECTURE/ÉCRITURE PARTAGÉE.
 *
 * L'entité `MlmEvent` existe en base depuis la baseline (24 juin 2026) mais n'était
 * branchée NULLE PART. Ce fichier est le premier à s'en servir : la logique métier
 * (cloisonnement + mise en forme) vit ICI, pour être appelée aussi bien par la route
 * mobile que par une future route web — comme `mobile-contacts` / `contact-io`.
 *
 * 🔴 CLOISONNEMENT PAR SOCIÉTÉ. Un événement est COLLECTIF : il appartient à la société
 * (son `mlmSlug`), pas au distributeur. Tous les distributeurs d'un même `mlmSlug` voient
 * les mêmes événements publiés. On résout la société via l'activité COURANTE du
 * distributeur (`activiteCourante`), jamais un slug venu du client.
 *
 * ⚠️ DÉMARRAGE « 0 migration » (31 déc. 2026) : le modèle `MlmEvent` ne porte pas encore
 * les nuances `objet` (opportunité/produits) ni `echelle` (nationale/internationale) de la
 * taxonomie mobile — on les OMET donc dans le DTO (champs optionnels). Les ajouter (avec
 * les `@@index` manquants) sera une étape ultérieure, par migration.
 */

// DTO renvoyé au mobile — MÊME forme que le type `Evenement` de l'app
// (apps/mobile/src/data/evenements-demo.ts), pour remplacer la source démo sans
// que l'écran change (même esprit que `Gens`).
export type TypeEvenementDTO = "REUNION_PRESENTATION" | "FORMATION" | "CONVENTION"
export type ModaliteEvenementDTO = "EN_LIGNE" | "PRESENTIEL"
export type EvenementDTO = {
  id: string
  type: TypeEvenementDTO
  titre: string
  modalite: ModaliteEvenementDTO
  debutIso: string
  objet?: "OPPORTUNITE" | "PRODUITS_SERVICES"
  echelle?: "NATIONALE" | "INTERNATIONALE"
  lieu?: string
  lien?: string
}

// EventType (base) -> type d'affichage mobile. Les trois formes de présentation
// (CONFERENCE / HOTEL_MEETING / WEBINAIRE) et AUTRE retombent sur « réunion de
// présentation » ; la modalité (en ligne / présentiel) se lit à part.
function versTypeDTO(t: MlmEvent["type"]): TypeEvenementDTO {
  if (t === "FORMATION") return "FORMATION"
  if (t === "CONVENTION") return "CONVENTION"
  return "REUNION_PRESENTATION"
}

function versDTO(e: MlmEvent): EvenementDTO {
  const enLigne = Boolean(e.onlineUrl)
  return {
    id: e.id,
    type: versTypeDTO(e.type),
    titre: e.title,
    modalite: enLigne ? "EN_LIGNE" : "PRESENTIEL",
    debutIso: e.startAt.toISOString(),
    lieu: enLigne ? undefined : e.location ?? undefined,
    lien: enLigne ? e.onlineUrl ?? undefined : undefined,
  }
}

/**
 * Les événements PUBLIÉS À VENIR de la société du distributeur, du plus proche au plus
 * lointain. `[]` si le distributeur n'a aucune activité (donc aucune société de rattachement).
 */
export async function evenementsAVenirPourUser(userId: string): Promise<EvenementDTO[]> {
  const activite = await activiteCourante(userId)
  if (!activite) return []
  const rows = await db.mlmEvent.findMany({
    where: { mlmSlug: activite.mlmSlug, status: "PUBLISHED", startAt: { gte: new Date() } },
    orderBy: { startAt: "asc" },
    take: 50,
  })
  return rows.map(versDTO)
}

// --- Création (amorce de test pour ce démarrage) -----------------------------

export type EntreeEvenement = {
  titre: string
  debutIso: string
  type?: string
  modalite?: string
  lieu?: string
  lien?: string
}

// type d'affichage mobile -> EventType (base), pour la création.
function versEventType(type: string | undefined, modalite: string | undefined): MlmEvent["type"] {
  if (type === "FORMATION") return "FORMATION"
  if (type === "CONVENTION") return "CONVENTION"
  return modalite === "EN_LIGNE" ? "WEBINAIRE" : "HOTEL_MEETING"
}

/**
 * Crée un événement pour la société du distributeur. `null` si aucune activité.
 *
 * ⚠️ DÉMARRAGE : on publie directement (`PUBLISHED`), pour qu'un événement de test soit
 * visible tout de suite. Le workflow normal (demande `PENDING` -> validation par un leader
 * -> `PUBLISHED`) sera câblé dans une étape ultérieure.
 */
export async function creerEvenementPourUser(userId: string, input: EntreeEvenement): Promise<EvenementDTO | null> {
  const activite = await activiteCourante(userId)
  if (!activite) return null
  const enLigne = input.modalite === "EN_LIGNE"
  const e = await db.mlmEvent.create({
    data: {
      requestedById: userId,
      mlmSlug: activite.mlmSlug,
      type: versEventType(input.type, input.modalite),
      title: input.titre,
      startAt: new Date(input.debutIso),
      location: enLigne ? null : input.lieu ?? null,
      onlineUrl: enLigne ? input.lien ?? null : null,
      status: "PUBLISHED",
      validatedById: userId,
      validatedAt: new Date(),
    },
  })
  return versDTO(e)
}
