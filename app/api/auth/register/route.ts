import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { creerCompte } from "@/lib/inscription"

export async function POST(req: Request) {
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Requête invalide" }, { status: 400 })

  // Le web exige prénom ET nom (le mobile se contente du prénom) : on garde la règle web ici.
  if (!body.firstName || !body.lastName) {
    return NextResponse.json({ error: "Champs manquants" }, { status: 400 })
  }

  // Parrainage : le web le porte dans le cookie posé par /r/{code}
  const ref = (await cookies()).get("atline_ref")?.value

  const r = await creerCompte({
    firstName: body.firstName,
    lastName: body.lastName,
    email: body.email,
    password: body.password,
    username: body.username,
    ref,
  })
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })

  const res = NextResponse.json({ ok: true, emailEnvoye: r.emailEnvoye })
  res.cookies.delete("atline_ref")
  return res
}
