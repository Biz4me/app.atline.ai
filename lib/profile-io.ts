import { db } from "@/lib/db"

// 🔴 LECTURE + ÉCRITURE DU PROFIL, PARTAGÉES web + mobile.
// Le web (`/api/me`, session NextAuth) et le mobile (`/api/auth/mobile/v1/profil`,
// Bearer) appellent EXACTEMENT ces fonctions. Une seule logique → web et mobile ne
// peuvent PAS diverger : la divergence silencieuse serait une panne muette (on
// empêche la CLASSE, pas juste un cas). Aucune authentification ici — l'appelant a
// déjà résolu le `userId` (cookie côté web, Bearer côté mobile) et le passe.

export const PROFILE_SELECT = {
  id: true,
  username: true,
  email: true,
  firstName: true,
  lastName: true,
  gender: true,
  phone: true,
  phone2: true,
  photoUrl: true,
  address: true,
  address2: true,
  postal: true,
  city: true,
  country: true,
  bio: true,
  socials: true,
  coaching: true,
  birthDate: true,
  personality: true,
  profession: true,
  education: true,
  locale: true,
  plan: true,
  planBillingCycle: true,
  planStartedAt: true,
  planExpiresAt: true,
  trialEndsAt: true,
  level: true,
  onboardingCompleted: true,
  createdAt: true,
} as const

/** Lit le profil complet + `hasPassword`. null si le compte n'existe pas. */
export async function readProfile(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { ...PROFILE_SELECT, passwordHash: true },
  })
  if (!user) return null
  const { passwordHash, ...rest } = user
  return { ...rest, hasPassword: !!passwordHash }
}

// Champs texte libres (Familles 1/2/3 : identité, adresse, perso).
const TEXT_FIELDS = [
  "firstName",
  "lastName",
  "gender",
  "phone",
  "phone2",
  "address",
  "address2",
  "postal",
  "city",
  "country",
  "bio",
  "profession",
  "education",
  "locale",
] as const
const PERSONALITIES = ["ROUGE", "VERT", "BLEU", "JAUNE"]

export type PatchProfileResult =
  | { ok: true; user: Record<string, unknown> }
  | { ok: false; status: number; error: string }

/**
 * Applique une mise à jour PARTIELLE du profil (on ne touche que les clés présentes).
 * Mêmes validations que le web : pseudo/email re-vérifiés serveur (un check client se
 * contourne), personnalité bornée à l'énum, photo plafonnée, prénom/nom non vidables.
 */
export async function applyProfilePatch(userId: string, body: unknown): Promise<PatchProfileResult> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, status: 400, error: "bad_request" }
  const b = body as Record<string, unknown>

  const data: Record<string, unknown> = {}
  for (const k of TEXT_FIELDS) {
    if (typeof b[k] === "string") {
      const v = (b[k] as string).trim()
      // firstName/lastName ne peuvent pas être vidés
      if ((k === "firstName" || k === "lastName") && !v) continue
      data[k] = v || null
    }
  }

  if (typeof b.photoUrl === "string") {
    const v = b.photoUrl.trim()
    if (v.length > 1_500_000) return { ok: false, status: 413, error: "image_too_large" }
    data.photoUrl = v || null
  }

  if (b.socials && typeof b.socials === "object" && !Array.isArray(b.socials)) {
    const clean: Record<string, string> = {}
    for (const [k, v] of Object.entries(b.socials as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) clean[k] = v.trim()
    }
    data.socials = clean
  }

  if (b.coaching && typeof b.coaching === "object" && !Array.isArray(b.coaching)) {
    const clean: Record<string, string> = {}
    for (const [k, v] of Object.entries(b.coaching as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) clean[k] = v.trim()
    }
    data.coaching = clean
  }

  if (typeof b.personality === "string" && PERSONALITIES.includes(b.personality)) data.personality = b.personality
  else if (b.personality === null || b.personality === "") data.personality = null

  if (typeof b.birthDate === "string" && b.birthDate) {
    const d = new Date(b.birthDate)
    if (!isNaN(d.getTime())) data.birthDate = d
  } else if (b.birthDate === null || b.birthDate === "") {
    data.birthDate = null
  }

  // Username : format + dispo re-vérifiés serveur
  if (typeof b.username === "string") {
    const u = b.username.trim().toLowerCase()
    if (!/^[a-z0-9._]{3,20}$/.test(u)) return { ok: false, status: 400, error: "username_invalid" }
    const existing = await db.user.findUnique({ where: { username: u }, select: { id: true } })
    if (existing && existing.id !== userId) return { ok: false, status: 409, error: "username_taken" }
    data.username = u
  }

  // Email : format + unicité (s'exclut soi-même)
  if (typeof b.email === "string") {
    const e = b.email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { ok: false, status: 400, error: "email_invalid" }
    const existing = await db.user.findUnique({ where: { email: e }, select: { id: true } })
    if (existing && existing.id !== userId) return { ok: false, status: 409, error: "email_taken" }
    data.email = e
  }

  const user = await db.user.update({ where: { id: userId }, data, select: PROFILE_SELECT })
  return { ok: true, user: user as Record<string, unknown> }
}
