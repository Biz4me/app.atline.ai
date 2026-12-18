import { NextRequest, NextResponse } from "next/server"
import { readFileSync } from "fs"
import { estVoixConnue } from "@/lib/voix-catalogue"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// UN ÉCHANTILLON AUDIO d'une voix du catalogue, pour l'écouter avant de choisir.
//
// 🔴 PUBLIC PAR CONCEPTION (`/api/public/` dans la liste blanche du middleware) :
// un lecteur audio ne porte pas de Bearer. C'est sans risque — contenu
// générique (la même phrase pour toutes), aucun id d'utilisateur, aucune donnée
// privée. On valide l'id contre le catalogue ET par une regex stricte (36
// caractères hex/tiret) pour ne servir que des fichiers attendus : pas de `.`
// ni de `/`, donc aucune remontée de chemin possible.
const DOSSIER = "/opt/atline/data/voix-samples"

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? ""
  if (!/^[0-9a-f-]{36}$/i.test(id) || !estVoixConnue(id)) {
    return NextResponse.json({ error: "voix inconnue" }, { status: 404 })
  }
  try {
    const buf = readFileSync(`${DOSSIER}/${id}.mp3`)
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    })
  } catch {
    return NextResponse.json({ error: "échantillon absent" }, { status: 404 })
  }
}
