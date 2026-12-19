// Client SERVEUR Upload-Post (rail de diffusion sociale de Nova).
//
// 🔴 La cle vit UNIQUEMENT ici, cote serveur (process.env.UPLOAD_POST_API_KEY).
// Elle n'est JAMAIS renvoyee au client mobile : le mobile passe par nos routes
// /api/auth/mobile/v1/social/*, qui appellent ces fonctions.
//
// Modele : 1 user Atline = 1 profil Upload-Post nomme `atl_<userId>`. Un seul
// compte Upload-Post (une seule cle) porte N profils ; le ciblage se fait par le
// parametre `user`. Pas de table : le nom du profil se derive de l'userId.
//
// Formats confirmes en reel : management (/uploadposts/*) en JSON ; publication
// (/upload_text) en application/x-www-form-urlencoded, `platform[]` repete.

const BASE = "https://api.upload-post.com"

function cle(): string {
  const k = process.env.UPLOAD_POST_API_KEY
  if (!k) throw new Error("UPLOAD_POST_API_KEY absente de l'environnement serveur.")
  return k
}

/** Nom de profil Upload-Post deterministe pour un user Atline. */
export function profilUser(userId: string): string {
  return `atl_${userId}`
}

type Reponse = { status: number; json: unknown }

async function lire(r: Response): Promise<unknown> {
  const texte = await r.text()
  if (!texte) return null
  try {
    return JSON.parse(texte)
  } catch {
    return { raw: texte }
  }
}

async function appelJson(method: string, chemin: string, corps?: unknown): Promise<Reponse> {
  const headers: Record<string, string> = { Authorization: `Apikey ${cle()}` }
  if (corps !== undefined) headers["Content-Type"] = "application/json"
  const r = await fetch(BASE + chemin, {
    method,
    headers,
    body: corps !== undefined ? JSON.stringify(corps) : undefined,
    cache: "no-store",
  })
  return { status: r.status, json: await lire(r) }
}

async function appelForm(chemin: string, champs: Record<string, string | string[]>): Promise<Reponse> {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(champs)) {
    if (Array.isArray(v)) v.forEach((item) => params.append(k, item))
    else params.append(k, v)
  }
  const r = await fetch(BASE + chemin, {
    method: "POST",
    headers: {
      Authorization: `Apikey ${cle()}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
    cache: "no-store",
  })
  return { status: r.status, json: await lire(r) }
}

export type ReseauConnecte = {
  plateforme: string
  handle: string | null
  reauthRequired: boolean
}

/**
 * Reseaux CONNECTES du profil du user. `social_accounts` renvoie une cle par
 * plateforme : objet = connecte, chaine vide/null = non connecte. On ne garde
 * que les connectes. `profilExiste` = false si le user n'a pas encore de profil.
 */
export async function comptesConnectes(
  userId: string,
): Promise<{ profilExiste: boolean; reseaux: ReseauConnecte[] }> {
  const { status, json } = await appelJson("GET", "/api/uploadposts/users")
  if (status !== 200) throw new Error(`Upload-Post /users: HTTP ${status}`)
  const profils = (json as { profiles?: Array<{ username?: string; social_accounts?: Record<string, unknown> }> })
    ?.profiles ?? []
  const p = profils.find((x) => x?.username === profilUser(userId))
  if (!p) return { profilExiste: false, reseaux: [] }
  const comptes = p.social_accounts ?? {}
  const reseaux: ReseauConnecte[] = []
  for (const [plateforme, v] of Object.entries(comptes)) {
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>
      reseaux.push({
        plateforme,
        handle: typeof o.handle === "string" ? o.handle : null,
        reauthRequired: o.reauth_required === true,
      })
    }
  }
  return { profilExiste: true, reseaux }
}

/** Cree le profil du user s'il n'existe pas (409 = deja la, OK). */
export async function assurerProfil(userId: string): Promise<void> {
  const { status, json } = await appelJson("POST", "/api/uploadposts/users", { username: profilUser(userId) })
  if (status === 200 || status === 201 || status === 409) return
  throw new Error(`Upload-Post create_user: HTTP ${status} ${JSON.stringify(json)}`)
}

/**
 * Lien de connexion WHITELABEL (a la marque Atline) : le distributeur l'ouvre
 * pour brancher SES reseaux en OAuth sur la page hebergee Upload-Post.
 * 🔴 `connect_title` sert AUSSI de nom du responsable RGPD sur la page -> on y
 * met le NOM de la marque (« Atline »), pas une phrase d'action.
 */
export async function lienConnexion(userId: string): Promise<string> {
  await assurerProfil(userId)
  const { status, json } = await appelJson("POST", "/api/uploadposts/users/generate-jwt", {
    username: profilUser(userId),
    language: "fr",
    connect_title: "Atline",
    connect_description: "Branche tes comptes pour publier depuis ton coach Atline.",
    redirect_button_text: "Revenir a Atline",
    platforms: ["instagram", "facebook", "linkedin", "x", "tiktok", "youtube", "bluesky", "threads"],
  })
  const url = (json as { access_url?: string })?.access_url
  if (status !== 200 || !url) throw new Error(`Upload-Post generate-jwt: HTTP ${status} ${JSON.stringify(json)}`)
  return url
}

export type ResultatPublication = {
  success: boolean
  results: Record<string, { success?: boolean; url?: string; error?: string }>
  usage?: { count?: number; limit?: number }
}

/** Publie un post TEXTE sur les plateformes choisies. Resultat par reseau. */
export async function publierTexte(
  userId: string,
  texte: string,
  plateformes: string[],
): Promise<ResultatPublication> {
  const { status, json } = await appelForm("/api/upload_text", {
    user: profilUser(userId),
    "platform[]": plateformes,
    title: texte,
  })
  if (status !== 200) throw new Error(`Upload-Post upload_text: HTTP ${status} ${JSON.stringify(json)}`)
  const d = (json ?? {}) as ResultatPublication
  return { success: !!d.success, results: d.results ?? {}, usage: d.usage }
}

// ─── STATISTIQUES (lecture seule) ────────────────────────────────────────────
// Trois lectures, trois chemins Upload-Post distincts (l'API ne nomme pas le
// profil pareil partout) : analytics de COMPTE sur /api/analytics/<username>,
// publications sur /uploadposts/post-analytics/cached?user=, audience sur
// /uploadposts/audience?user=. Tout reste cote serveur ; le mobile ne voit que
// le resultat deja mis en forme.

// Plateformes dont l'endpoint analytics de compte accepte le nom (les autres,
// ex. discord/nostr, renverraient un « non supporte » par reseau).
const ANALYTICS_OK = new Set([
  "instagram",
  "tiktok",
  "linkedin",
  "facebook",
  "x",
  "youtube",
  "threads",
  "pinterest",
  "bluesky",
  "google_business",
  "telegram",
  "mastodon",
])

export type StatsCompte = {
  profilExiste: boolean
  plateformes: string[]
  parReseau: Record<string, Record<string, unknown>>
}

/**
 * Analytics de COMPTE (vue d'ensemble) : followers/reach/vues/likes… par reseau,
 * uniquement pour les reseaux CONNECTES que l'endpoint analytics accepte. Un 200
 * peut contenir des erreurs PAR reseau (reauth, non supporte) : on les laisse
 * passer telles quelles, l'ecran « Statut des donnees » les montre honnetement.
 */
export async function statsCompte(userId: string): Promise<StatsCompte> {
  const { profilExiste, reseaux } = await comptesConnectes(userId)
  if (!profilExiste) return { profilExiste: false, plateformes: [], parReseau: {} }
  const plateformes = reseaux.map((r) => r.plateforme).filter((p) => ANALYTICS_OK.has(p))
  if (plateformes.length === 0) return { profilExiste: true, plateformes: [], parReseau: {} }
  const { status, json } = await appelJson(
    "GET",
    `/api/analytics/${encodeURIComponent(profilUser(userId))}?platforms=${encodeURIComponent(plateformes.join(","))}`,
  )
  if (status !== 200) throw new Error(`Upload-Post analytics: HTTP ${status} ${JSON.stringify(json)}`)
  return { profilExiste: true, plateformes, parReseau: (json ?? {}) as Record<string, Record<string, unknown>> }
}

export type PublicationStat = {
  post_id?: string
  platform?: string
  date?: string
  captured_at?: string
  metrics?: Record<string, unknown>
  post_url?: string
  media_type?: string
  upload_timestamp?: string
}

/**
 * Publications recentes AVEC leurs metriques. Lecture du CACHE Upload-Post
 * (pas de limite de debit, contrairement aux lectures « live »). `metrics` varie
 * selon la plateforme : on passe l'objet tel quel.
 */
export async function publicationsRecentes(
  userId: string,
  limit = 50,
  platform?: string,
): Promise<{ publications: PublicationStat[]; aEncore: boolean }> {
  const q = new URLSearchParams({ user: profilUser(userId), limit: String(Math.min(Math.max(limit, 1), 200)) })
  if (platform) q.set("platform", platform)
  const { status, json } = await appelJson("GET", `/api/uploadposts/post-analytics/cached?${q.toString()}`)
  if (status !== 200) throw new Error(`Upload-Post post-analytics/cached: HTTP ${status} ${JSON.stringify(json)}`)
  const d = (json ?? {}) as { posts?: PublicationStat[]; has_more?: boolean }
  return { publications: Array.isArray(d.posts) ? d.posts : [], aEncore: d.has_more === true }
}

export type Audience = {
  disponible: boolean
  raison?: string
  donnees?: Record<string, unknown>
}

/**
 * Audience (demographie). TikTok SEUL aujourd'hui cote Upload-Post : un autre
 * reseau renvoie 400 `platform_not_supported`. On transforme les refus connus
 * (400/404/409) en `disponible:false` + raison, pour un etat vide honnete plutot
 * qu'une erreur.
 */
export async function audience(userId: string, platform = "tiktok"): Promise<Audience> {
  const q = new URLSearchParams({ platform, user: profilUser(userId) })
  const { status, json } = await appelJson("GET", `/api/uploadposts/audience?${q.toString()}`)
  if (status === 200) return { disponible: true, donnees: (json ?? {}) as Record<string, unknown> }
  if (status === 400 || status === 404 || status === 409) {
    const raison = (json as { error_code?: string })?.error_code ?? `http_${status}`
    return { disponible: false, raison }
  }
  throw new Error(`Upload-Post audience: HTTP ${status} ${JSON.stringify(json)}`)
}

// ─── CALENDRIER (programmation + historique) ─────────────────────────────────
// Upload-Post n'a PAS d'endpoint unique « tous les posts » : on fusionne deux
// lectures — /uploadposts/schedule (à venir, pas de statut = tous « programmés »)
// et /uploadposts/history (publiés/échecs). Programmer = `scheduled_date` sur
// /upload_text (pas d'endpoint dédié). Tout reste cote serveur.

export type Evenement = {
  id: string
  dateIso: string
  statut: "programme" | "publie" | "echec"
  plateformes: string[]
  titre: string
  mediaType: string
  url: string | null
}

/** Programme un post TEXTE à une date FUTURE (ISO-8601 ; UTC sauf `timezone`). */
export async function programmerTexte(
  userId: string,
  texte: string,
  plateformes: string[],
  dateIso: string,
  timezone?: string,
): Promise<{ success: boolean; jobId: string | null; scheduledDate: string | null }> {
  const champs: Record<string, string | string[]> = {
    user: profilUser(userId),
    "platform[]": plateformes,
    title: texte,
    scheduled_date: dateIso,
  }
  if (timezone) champs.timezone = timezone
  const { status, json } = await appelForm("/api/upload_text", champs)
  if (status !== 200 && status !== 202) throw new Error(`Upload-Post schedule upload_text: HTTP ${status} ${JSON.stringify(json)}`)
  const d = (json ?? {}) as { success?: boolean; job_id?: string; scheduled_date?: string }
  return { success: d.success !== false, jobId: d.job_id ?? null, scheduledDate: d.scheduled_date ?? null }
}

// Posts PROGRAMMÉS (pending) sur la fenêtre. Pas de statut → tous « programme ».
async function postsProgrammes(userId: string, fromIso: string, toIso: string): Promise<Evenement[]> {
  const q = new URLSearchParams({ profile_username: profilUser(userId), from: fromIso, to: toIso })
  const { status, json } = await appelJson("GET", `/api/uploadposts/schedule?${q.toString()}`)
  if (status !== 200) return []
  const arr = (json as { scheduled_posts?: unknown[] })?.scheduled_posts
  if (!Array.isArray(arr)) return []
  return arr
    .map((x) => {
      const o = x as Record<string, unknown>
      return {
        id: String(o.job_id ?? ""),
        dateIso: typeof o.scheduled_date === "string" ? o.scheduled_date : "",
        statut: "programme" as const,
        plateformes: Array.isArray(o.platforms) ? (o.platforms as string[]) : [],
        titre: typeof o.title === "string" ? o.title : "",
        mediaType: typeof o.post_type === "string" ? o.post_type : "",
        url: null,
      }
    })
    .filter((e) => e.dateIso)
}

// Historique PUBLIÉ/ÉCHEC. Les lignes sont PAR plateforme → on REGROUPE par
// request_id (ou job_id, ou timestamp+titre) pour une entrée de calendrier par post.
async function historiquePosts(userId: string, start: string, end: string): Promise<Evenement[]> {
  const q = new URLSearchParams({ profile_username: profilUser(userId), start, end, limit: "100" })
  const { status, json } = await appelJson("GET", `/api/uploadposts/history?${q.toString()}`)
  if (status !== 200) return []
  const rows = (json as { history?: unknown[] })?.history
  if (!Array.isArray(rows)) return []
  const groupes = new Map<string, { ev: Evenement; ok: boolean }>()
  for (const r of rows) {
    const o = r as Record<string, unknown>
    const ts = typeof o.upload_timestamp === "string" ? o.upload_timestamp : ""
    const titre = typeof o.post_title === "string" ? o.post_title : ""
    const cle = String(o.request_id ?? o.job_id ?? `${ts}|${titre}`)
    const plat = typeof o.platform === "string" ? o.platform : ""
    const ok = o.success === true
    const url = typeof o.post_url === "string" ? o.post_url : null
    const g = groupes.get(cle)
    if (g) {
      if (plat && !g.ev.plateformes.includes(plat)) g.ev.plateformes.push(plat)
      if (ok) g.ok = true
      if (ok && url && !g.ev.url) g.ev.url = url
    } else {
      groupes.set(cle, {
        ok,
        ev: {
          id: cle,
          dateIso: ts,
          statut: "publie",
          plateformes: plat ? [plat] : [],
          titre,
          mediaType: typeof o.media_type === "string" ? o.media_type : "",
          url: ok ? url : null,
        },
      })
    }
  }
  return [...groupes.values()].map(({ ev, ok }) => ({ ...ev, statut: ok ? ("publie" as const) : ("echec" as const) })).filter((e) => e.dateIso)
}

/** Vue calendrier d'un mois : programmés + historique fusionnés, triés par date. */
export async function calendrier(userId: string, from: string, to: string): Promise<{ evenements: Evenement[] }> {
  const [prog, hist] = await Promise.all([
    postsProgrammes(userId, `${from}T00:00:00Z`, `${to}T23:59:59Z`),
    historiquePosts(userId, from, to),
  ])
  const evenements = [...prog, ...hist].sort((a, b) => a.dateIso.localeCompare(b.dateIso))
  return { evenements }
}

/** Annule un post programmé (et libère ses crédits). */
export async function annulerProgramme(jobId: string): Promise<boolean> {
  const { status } = await appelJson("DELETE", `/api/uploadposts/schedule/${encodeURIComponent(jobId)}`)
  return status === 200
}
