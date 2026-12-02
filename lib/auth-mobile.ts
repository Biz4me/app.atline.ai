import { createHash, randomBytes } from "crypto"
import { encode, decode } from "next-auth/jwt"
import { db } from "@/lib/db"

// Jetons du flux MOBILE. Une seule identité web+mobile : l'access token est un
// JWT NextAuth frappé avec le MÊME secret (NEXTAUTH_SECRET). Le web le pose en
// cookie ; le mobile l'envoie en `Authorization: Bearer`. Le refresh, lui, est
// opaque et révocable (stocké en empreinte dans MobileRefreshToken).

const SECRET = process.env.NEXTAUTH_SECRET ?? ""
const ACCESS_MAXAGE_S = 15 * 60 // access token : 15 min
const REFRESH_TTL_MS = 60 * 24 * 60 * 60 * 1000 // refresh token : 60 jours

export type MobileUser = {
  id: string
  email: string
  username: string
  firstName: string
  lastName: string
  plan: string
  photoUrl: string | null
  onboardingCompleted: boolean
}

/** Access token court = JWT NextAuth (même secret que le web). */
export async function mintAccessToken(userId: string, onboardingCompleted: boolean): Promise<string> {
  return encode({ token: { id: userId, onboardingCompleted }, secret: SECRET, maxAge: ACCESS_MAXAGE_S })
}

/** Décode le `Authorization: Bearer <access>` -> userId, ou null si invalide/expiré. */
export async function userIdFromBearer(req: Request): Promise<string | null> {
  const header = req.headers.get("authorization") || ""
  const m = header.match(/^Bearer\s+(.+)$/i)
  if (!m) return null
  try {
    const payload = await decode({ token: m[1], secret: SECRET })
    return payload?.id ? String(payload.id) : null
  } catch {
    return null
  }
}

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex")

/** Émet un refresh token opaque ; n'en stocke que l'empreinte. */
export async function issueRefreshToken(userId: string, device?: string | null): Promise<string> {
  const raw = randomBytes(32).toString("base64url")
  await db.mobileRefreshToken.create({
    data: { tokenHash: hash(raw), userId, device: device ?? null, expiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
  })
  return raw
}

/** Rotation : consomme l'ancien refresh, en émet un nouveau. null si invalide/expiré/révoqué. */
export async function rotateRefreshToken(
  raw: string,
  device?: string | null,
): Promise<{ userId: string; refreshToken: string } | null> {
  const row = await db.mobileRefreshToken.findUnique({ where: { tokenHash: hash(raw) } })
  if (!row || row.revokedAt || row.expiresAt.getTime() < Date.now()) return null
  const next = randomBytes(32).toString("base64url")
  await db.$transaction([
    db.mobileRefreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } }),
    db.mobileRefreshToken.create({
      data: {
        tokenHash: hash(next),
        userId: row.userId,
        device: device ?? row.device,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    }),
  ])
  return { userId: row.userId, refreshToken: next }
}

/** Révoque un refresh token (déconnexion de cet appareil). */
export async function revokeRefreshToken(raw: string): Promise<void> {
  await db.mobileRefreshToken.updateMany({
    where: { tokenHash: hash(raw), revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

/** Profil public renvoyé aux clients mobile. */
export async function mobileUser(userId: string): Promise<MobileUser | null> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      username: true,
      firstName: true,
      lastName: true,
      plan: true,
      photoUrl: true,
      onboardingCompleted: true,
    },
  })
  return u ? { ...u, plan: String(u.plan) } : null
}
