import { NextResponse } from "next/server"
import { creerCompte } from "@/lib/inscription"
import { issueRefreshToken, mintAccessToken, mobileUser } from "@/lib/auth-mobile"

// Inscription gratuite mobile (plan DISTRIBUTEUR par défaut). Même création de
// compte que le web, via la source unique lib/inscription. Parrainage par le
// corps (`ref`) car le mobile n'a pas le cookie posé par /r/{code}.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Requête invalide" }, { status: 400 })

  const r = await creerCompte({
    firstName: body.firstName,
    lastName: body.lastName, // optionnel côté mobile (prénom seul)
    email: body.email,
    password: body.password,
    username: body.username,
    ref: body.ref,
  })
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })

  const [accessToken, refreshToken, user] = await Promise.all([
    mintAccessToken(r.userId, false),
    issueRefreshToken(r.userId, req.headers.get("user-agent")),
    mobileUser(r.userId),
  ])
  return NextResponse.json({ accessToken, refreshToken, user, emailEnvoye: r.emailEnvoye }, { status: 201 })
}
