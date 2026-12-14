import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { sendVerificationEmail } from "@/lib/email-verification"

// SOURCE UNIQUE de création de compte, partagée par le web (/api/auth/register)
// et le mobile (/api/auth/mobile/v1/signup). Aucune règle dupliquée : format
// d'identifiant, unicité e-mail/username, hash bcrypt, parrainage mononiveau.
// Le web porte le parrainage par cookie, le mobile par le corps de requête.

const FORMAT = /^[a-z0-9._]{3,20}$/

export function normUsername(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "")
}

// Capitale initiale, gère composés / tirets / apostrophes : "haure-pallesi" -> "Haure-Pallesi"
function titleCase(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/(^|[\s\-'])([a-zà-ÿ])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
}

async function freeUsername(base: string): Promise<string> {
  const root = base || "membre"
  for (let i = 0; i < 15; i++) {
    const candidate = i === 0 ? root : `${root}${Math.floor(Math.random() * 99999)}`
    if (FORMAT.test(candidate)) {
      const taken = await db.user.findUnique({ where: { username: candidate }, select: { id: true } })
      if (!taken) return candidate
    }
  }
  return `membre${Date.now().toString().slice(-6)}`
}

export type InscriptionInput = {
  firstName: string
  lastName?: string | null
  email: string
  password: string
  username?: string | null
  ref?: string | null
}

export type InscriptionResult = { ok: true; userId: string; emailEnvoye: boolean } | { ok: false; status: number; error: string }

export async function creerCompte(input: InscriptionInput): Promise<InscriptionResult> {
  const { email, password } = input
  if (!input.firstName || !email || !password) {
    return { ok: false, status: 400, error: "Champs manquants" }
  }
  if (String(password).length < 8) {
    return { ok: false, status: 400, error: "Mot de passe trop court (8 car. min)" }
  }

  // Normalisation autoritaire : noms en capitale initiale, e-mail en minuscules.
  // Le nom est optionnel (le mobile ne demande que le prénom).
  const cleanFirst = titleCase(String(input.firstName))
  const cleanLast = titleCase(String(input.lastName ?? ""))
  const cleanEmail = String(email).trim().toLowerCase()

  if (await db.user.findUnique({ where: { email: cleanEmail }, select: { id: true } })) {
    return { ok: false, status: 409, error: "Email déjà utilisé" }
  }

  // Identifiant : celui choisi (validé) sinon généré disponible.
  let username = String(input.username ?? "").toLowerCase().trim()
  if (username) {
    if (!FORMAT.test(username)) {
      return { ok: false, status: 400, error: "Identifiant invalide (3-20 car. : lettres, chiffres, . _)" }
    }
    if (await db.user.findUnique({ where: { username }, select: { id: true } })) {
      return { ok: false, status: 409, error: "Identifiant déjà pris" }
    }
  } else {
    username = await freeUsername(normUsername(`${cleanFirst}${cleanLast}`))
  }

  const passwordHash = await bcrypt.hash(String(password), 12)
  const user = await db.user.create({
    data: { firstName: cleanFirst, lastName: cleanLast, email: cleanEmail, username, passwordHash },
    select: { id: true },
  })

  // Parrainage (mononiveau). Le code du parrain ne peut pas être le sien.
  const ref = String(input.ref ?? "").toLowerCase().trim()
  if (ref && ref !== username) {
    try {
      const referrer = await db.user.findUnique({ where: { username: ref }, select: { id: true } })
      if (referrer && referrer.id !== user.id) {
        await db.atlineReferral.create({ data: { referrerId: referrer.id, referredId: user.id, level: 1 } })
      }
    } catch {}
  }

  // Vérification e-mail DOUCE : on envoie le lien sans bloquer (inerte si Brevo off),
  // mais on NE JETTE PLUS le résultat — un échec d'envoi doit se voir.
  const emailEnvoye = await sendVerificationEmail(user.id, cleanEmail, cleanFirst)
  if (!emailEnvoye) {
    console.warn(`[inscription] e-mail de vérification NON envoyé — user=${user.id} email=${cleanEmail}`)
  }

  return { ok: true, userId: user.id, emailEnvoye }
}

/**
 * Connexion Google : trouve l'utilisateur par e-mail (Google vérifie l'e-mail,
 * donc on lie au compte existant) sinon le crée — même logique que l'adapter
 * NextAuth (prénom/nom dérivés du `name`, username auto-généré, e-mail vérifié,
 * pas de mot de passe). Renvoie l'id de l'utilisateur.
 */
export async function trouverOuCreerParGoogle(input: {
  email: string
  name?: string | null
  photo?: string | null
}): Promise<string> {
  const email = String(input.email).trim().toLowerCase()
  const existing = await db.user.findUnique({ where: { email }, select: { id: true } })
  if (existing) return existing.id

  const parts = String(input.name || "").trim().split(/\s+/).filter(Boolean)
  const emailLocal = email.split("@")[0]
  const firstName = titleCase(parts[0] || emailLocal || "Membre")
  const lastName = titleCase(parts.slice(1).join(" "))
  const username = await freeUsername(normUsername(`${firstName}${lastName}`) || normUsername(emailLocal) || "membre")

  const user = await db.user.create({
    data: { email, emailVerified: new Date(), firstName, lastName, username, photoUrl: input.photo ?? null },
    select: { id: true },
  })
  return user.id
}
