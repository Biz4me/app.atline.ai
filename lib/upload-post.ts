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

// 🔴 TROIS espaces de contenu par user (genres) : PERSO (sa vie / lifestyle),
// OFFRE (ce qu'il vend) et PARTENAIRE (attirer son equipe — libelle « Parrainage »
// cote UI), chacun = un profil Upload-Post DISTINCT (jeu de comptes connectes a
// lui). `offre` reste le profil HISTORIQUE `atl_<userId>` et `partenaire` garde
// `_part` : retro-compatible, aucune connexion existante n'est orpheline. `perso`
// est le nouveau genre (`_perso`).
export type NatureProfil = "perso" | "offre" | "partenaire"

/** Nom de profil Upload-Post deterministe pour un user Atline et une nature. */
export function profilUser(userId: string, nature: NatureProfil = "offre"): string {
  if (nature === "partenaire") return `atl_${userId}_part`
  if (nature === "perso") return `atl_${userId}_perso`
  return `atl_${userId}`
}

/** Lit une `nature` depuis un parametre de requete (query ou body). Defaut `offre`. */
export function natureDepuisParam(v: unknown): NatureProfil {
  return v === "perso" || v === "partenaire" ? v : "offre"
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

// Multipart (pour les PHOTOS/VIDÉOS) : on ne fixe PAS le Content-Type, `fetch` le
// pose avec la frontière. Les fichiers (Blob) OU des URLs https passent par `photos[]`.
async function appelFormData(chemin: string, fd: FormData): Promise<Reponse> {
  const r = await fetch(BASE + chemin, {
    method: "POST",
    headers: { Authorization: `Apikey ${cle()}` },
    body: fd,
    cache: "no-store",
  })
  return { status: r.status, json: await lire(r) }
}

export type ReseauConnecte = {
  plateforme: string
  handle: string | null
  /** Nom d'affichage du compte (Upload-Post `display_name`). */
  displayName: string | null
  /** URL de la photo de profil du compte (Upload-Post `social_images`, string directe). */
  avatarUrl: string | null
  reauthRequired: boolean
}

/**
 * Reseaux CONNECTES du profil du user. `social_accounts` renvoie une cle par
 * plateforme : objet = connecte, chaine vide/null = non connecte. On ne garde
 * que les connectes. `profilExiste` = false si le user n'a pas encore de profil.
 */
export async function comptesConnectes(
  userId: string,
  nature: NatureProfil = "offre",
): Promise<{ profilExiste: boolean; reseaux: ReseauConnecte[] }> {
  const { status, json } = await appelJson("GET", "/api/uploadposts/users")
  if (status !== 200) throw new Error(`Upload-Post /users: HTTP ${status}`)
  const profils = (json as { profiles?: Array<{ username?: string; social_accounts?: Record<string, unknown> }> })
    ?.profiles ?? []
  const p = profils.find((x) => x?.username === profilUser(userId, nature))
  if (!p) return { profilExiste: false, reseaux: [] }
  const comptes = p.social_accounts ?? {}
  const reseaux: ReseauConnecte[] = []
  for (const [plateforme, v] of Object.entries(comptes)) {
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>
      reseaux.push({
        plateforme,
        handle: typeof o.handle === "string" ? o.handle : null,
        displayName: typeof o.display_name === "string" ? o.display_name : null,
        avatarUrl: typeof o.social_images === "string" ? o.social_images : null,
        reauthRequired: o.reauth_required === true,
      })
    }
  }
  return { profilExiste: true, reseaux }
}

/** Cree le profil du user (pour une nature) s'il n'existe pas (409 = deja la, OK). */
export async function assurerProfil(userId: string, nature: NatureProfil = "offre"): Promise<void> {
  const { status, json } = await appelJson("POST", "/api/uploadposts/users", { username: profilUser(userId, nature) })
  if (status === 200 || status === 201 || status === 409) return
  throw new Error(`Upload-Post create_user: HTTP ${status} ${JSON.stringify(json)}`)
}

/**
 * Lien de connexion WHITELABEL (a la marque Atline) : le distributeur l'ouvre
 * pour brancher SES reseaux en OAuth sur la page hebergee Upload-Post.
 * 🔴 `connect_title` sert AUSSI de nom du responsable RGPD sur la page -> on y
 * met le NOM de la marque (« Atline »), pas une phrase d'action.
 */
export async function lienConnexion(userId: string, nature: NatureProfil = "offre"): Promise<string> {
  await assurerProfil(userId, nature)
  const { status, json } = await appelJson("POST", "/api/uploadposts/users/generate-jwt", {
    username: profilUser(userId, nature),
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

// 🔴 Slug Connect API par plateforme : identique à notre clé SAUF Google Business
// (nous : `google_business` ; Connect API : `google-business`). La DÉCONNEXION, elle,
// prend la clé TELLE QU'ELLE apparaît dans `social_accounts` → pas de mapping.
const SLUG_CONNECT: Record<string, string> = { google_business: "google-business" }

/**
 * CONNEXION EN UN SEUL PAS à UN réseau précis (Connect API). Contrairement à la page
 * hébergée (`lienConnexion`, qui liste tous les réseaux), `/oauth/{platform}/start`
 * renvoie directement l'URL d'autorisation OAuth DU réseau choisi → le mobile l'ouvre
 * et arrive droit sur la page du réseau. Lien valable 15 min, `state` à usage unique.
 */
export async function lienOAuthReseau(userId: string, nature: NatureProfil, plateforme: string): Promise<string> {
  await assurerProfil(userId, nature)
  const slug = SLUG_CONNECT[plateforme] ?? plateforme
  const { status, json } = await appelJson("POST", `/api/uploadposts/oauth/${encodeURIComponent(slug)}/start`, {
    profile: profilUser(userId, nature),
  })
  const url = (json as { authorize_url?: string })?.authorize_url
  if (status !== 200 || !url) throw new Error(`Upload-Post oauth start: HTTP ${status} ${JSON.stringify(json)}`)
  return url
}

/**
 * DÉCONNECTE UN réseau d'un espace (le « × »). Retire le réseau de `social_accounts`
 * du profil ; ne touche NI le profil NI les autres réseaux. `social_platform` = la clé
 * telle qu'elle apparaît dans `social_accounts` (donc notre clé, ex. `google_business`).
 * Idempotent côté Upload-Post (200 même si déjà déconnecté).
 */
export async function deconnecterReseau(userId: string, nature: NatureProfil, plateforme: string): Promise<boolean> {
  const { status } = await appelJson("DELETE", "/api/uploadposts/users/social", {
    profile_username: profilUser(userId, nature),
    social_platform: plateforme,
  })
  return status === 200
}

/**
 * SUPPRIME UN espace entier (le profil Upload-Post keyé par nature). Débranche TOUS
 * ses réseaux et retire ses programmations/historique côté Upload-Post. Idempotent :
 * 404 (profil déjà absent) est traité comme un succès.
 */
export async function supprimerProfil(userId: string, nature: NatureProfil): Promise<boolean> {
  const { status } = await appelJson("DELETE", "/api/uploadposts/users", {
    username: profilUser(userId, nature),
  })
  return status === 200 || status === 404
}

export type ResultatPublication = {
  success: boolean
  results: Record<string, { success?: boolean; url?: string; error?: string }>
  usage?: { count?: number; limit?: number }
}

/** Publie un post TEXTE sur les plateformes choisies. Resultat par reseau.
 * 🔴 `nature` cible l'espace (chacun = son profil Upload-Post). Defaut `offre`
 * = le profil historique → les appels existants ne changent pas de cible. */
export async function publierTexte(
  userId: string,
  texte: string,
  plateformes: string[],
  nature: NatureProfil = "offre",
): Promise<ResultatPublication> {
  const { status, json } = await appelForm("/api/upload_text", {
    user: profilUser(userId, nature),
    "platform[]": plateformes,
    title: texte,
  })
  if (status !== 200) throw new Error(`Upload-Post upload_text: HTTP ${status} ${JSON.stringify(json)}`)
  const d = (json ?? {}) as ResultatPublication
  return { success: !!d.success, results: d.results ?? {}, usage: d.usage }
}

// Une image à publier : soit un fichier (Blob, reçu en multipart du mobile), soit une
// URL https publique (test, ou image déjà hébergée). Upload-Post accepte les deux dans
// `photos[]`.
export type ImageAPublier = Blob | string

// Remplit un FormData commun aux photos (publication ET programmation).
function champsPhotos(userId: string, texte: string, plateformes: string[], images: ImageAPublier[], nature: NatureProfil): FormData {
  const fd = new FormData()
  fd.append("user", profilUser(userId, nature))
  plateformes.forEach((p) => fd.append("platform[]", p))
  if (texte) fd.append("title", texte) // légende OPTIONNELLE pour une photo
  images.forEach((img, i) => {
    if (typeof img === "string") fd.append("photos[]", img)
    else fd.append("photos[]", img, `photo${i}.jpg`)
  })
  return fd
}

/**
 * Publie un post PHOTO (1+ images, légende optionnelle) sur les plateformes choisies.
 * 🔴 YouTube n'est PAS sur cet endpoint (vidéo seule) ; Instagram/TikTok/Pinterest OUI.
 * `nature` cible l'espace. Résultat par réseau, même forme que le texte.
 */
export async function publierPhotos(
  userId: string,
  texte: string,
  plateformes: string[],
  images: ImageAPublier[],
  nature: NatureProfil = "offre",
): Promise<ResultatPublication> {
  const { status, json } = await appelFormData("/api/upload_photos", champsPhotos(userId, texte, plateformes, images, nature))
  if (status !== 200) throw new Error(`Upload-Post upload_photos: HTTP ${status} ${JSON.stringify(json)}`)
  const d = (json ?? {}) as ResultatPublication
  return { success: !!d.success, results: d.results ?? {}, usage: d.usage }
}

/** Programme un post PHOTO à une date FUTURE (ISO-8601 ; UTC sauf `timezone`). */
export async function programmerPhotos(
  userId: string,
  texte: string,
  plateformes: string[],
  images: ImageAPublier[],
  dateIso: string,
  timezone?: string,
  nature: NatureProfil = "offre",
): Promise<{ success: boolean; jobId: string | null; scheduledDate: string | null }> {
  const fd = champsPhotos(userId, texte, plateformes, images, nature)
  fd.append("scheduled_date", dateIso)
  if (timezone) fd.append("timezone", timezone)
  const { status, json } = await appelFormData("/api/upload_photos", fd)
  if (status !== 200 && status !== 202) throw new Error(`Upload-Post schedule upload_photos: HTTP ${status} ${JSON.stringify(json)}`)
  const d = (json ?? {}) as { success?: boolean; job_id?: string; scheduled_date?: string }
  return { success: d.success !== false, jobId: d.job_id ?? null, scheduledDate: d.scheduled_date ?? null }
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
  nature: NatureProfil = "offre",
): Promise<{ success: boolean; jobId: string | null; scheduledDate: string | null }> {
  const champs: Record<string, string | string[]> = {
    user: profilUser(userId, nature),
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

// ─── RÉACTIONS : commentaires · messages (DMs) · réponses auto ────────────────
// Les formes de réponse d'Upload-Post varient beaucoup par plateforme : on lit
// défensivement (clés alternatives), et chaque fonction renvoie un défaut sûr sur
// échec. La clé reste côté serveur ; le mobile passe par /social/*.

const str = (v: unknown): string => (typeof v === "string" ? v : "")

// `hidden` = le commentaire est masqué (champ `hidden` IG/Bluesky, `is_hidden` Facebook).
export type CommentaireSocial = { id: string; auteur: string; texte: string; dateIso: string; hidden: boolean }

/**
 * Commentaires d'une publication (platform + post_id de l'historique).
 * Avec `commentId`, Upload-Post renvoie les RÉPONSES à ce commentaire (même endpoint).
 */
export async function commentaires(userId: string, platform: string, postId: string, nature: NatureProfil = "offre", commentId?: string): Promise<CommentaireSocial[]> {
  const q = new URLSearchParams({ platform, user: profilUser(userId, nature), post_id: postId, limit: "50" })
  if (commentId) q.set("comment_id", commentId)
  const { status, json } = await appelJson("GET", `/api/uploadposts/comments?${q.toString()}`)
  if (status !== 200) return []
  const arr = (json as { comments?: unknown[] })?.comments
  if (!Array.isArray(arr)) return []
  return arr
    .map((x) => {
      const o = x as Record<string, unknown>
      const u = (o.user ?? o.author ?? o.from ?? {}) as Record<string, unknown>
      return {
        id: str(o.id),
        // auteur : d'abord l'objet imbrique (user/author/from), puis des champs plats
        // (les REPONSES exposent parfois le nom autrement). Vide si introuvable -> l'UI met "Inconnu".
        auteur: str(u.username) || str(u.handle) || str(u.display_name) || str(u.name)
          || str(o.username) || str(o.from_username) || str(o.author_username) || str(o.handle) || str(o.display_name) || "",
        texte: str(o.text) || str(o.message),
        dateIso: str(o.timestamp) || str(o.created_at) || str(o.created_time) || "",
        hidden: o.hidden === true || o.is_hidden === true,
      }
    })
    .filter((c) => c.id)
}

/**
 * Masque (hide) ou réaffiche (unhide) un commentaire. Upload-Post n'a pas de
 * booléen : on envoie le VERBE voulu (rejouer un verbe ne s'inverse pas).
 * IG/Bluesky : hide/unhide sur comment_id. TikTok/Facebook exigent/recommandent post_id.
 */
export async function masquerCommentaire(
  userId: string,
  platform: string,
  commentId: string,
  masquer: boolean,
  nature: NatureProfil = "offre",
  postId?: string,
): Promise<boolean> {
  const corps: Record<string, string> = { platform, user: profilUser(userId, nature), comment_id: commentId, action: masquer ? "hide" : "unhide" }
  if (postId) corps.post_id = postId
  const { status, json } = await appelJson("POST", "/api/uploadposts/comments/action", corps)
  if (status !== 200) return false
  return (json as { success?: boolean })?.success !== false
}

/**
 * Supprime un commentaire. DELETE accepte un body, mais Upload-Post accepte aussi
 * POST avec le même corps → on prend POST (plus sûr côté clients/body).
 * LinkedIn exige post_id, Facebook le recommande ; ignoré ailleurs.
 */
export async function supprimerCommentaire(
  userId: string,
  platform: string,
  commentId: string,
  nature: NatureProfil = "offre",
  postId?: string,
): Promise<boolean> {
  const corps: Record<string, string> = { platform, user: profilUser(userId, nature), comment_id: commentId }
  if (postId) corps.post_id = postId
  const { status, json } = await appelJson("POST", "/api/uploadposts/comments/delete", corps)
  if (status !== 200) return false
  return (json as { success?: boolean })?.success !== false
}

/** Répond à un commentaire (commentId), ou commente la publication (postId seul). */
export async function repondreCommentaire(
  userId: string,
  platform: string,
  message: string,
  commentId?: string,
  postId?: string,
  nature: NatureProfil = "offre",
): Promise<{ success: boolean; id: string | null }> {
  const corps: Record<string, string> = { platform, user: profilUser(userId, nature), message }
  if (commentId) corps.comment_id = commentId
  if (postId) corps.post_id = postId // TikTok exige post_id même pour une réponse
  const { status, json } = await appelJson("POST", "/api/uploadposts/comments/create", corps)
  if (status !== 200 && status !== 201) return { success: false, id: null }
  const d = (json ?? {}) as { success?: boolean; id?: string; result?: { comment_id?: string } }
  return { success: d.success !== false, id: d.id ?? d.result?.comment_id ?? null }
}

/**
 * Réponse PRIVÉE à un commentaire = un DM à son auteur (Instagram/Facebook).
 * Upload-Post résout le destinataire à partir du `comment_id` (endpoint distinct de
 * `/comments/create`, qui, lui, répond PUBLIQUEMENT). Contraintes du réseau remontées
 * en `raison` : quota du jour (partagé), fenêtre de 7 jours, une seule par commentaire.
 */
export async function repondrePriveeCommentaire(
  userId: string,
  platform: string,
  commentId: string,
  message: string,
  nature: NatureProfil = "offre",
): Promise<{ success: boolean; raison?: string }> {
  const { status, json } = await appelJson("POST", "/api/uploadposts/comments/reply", {
    platform,
    user: profilUser(userId, nature),
    comment_id: commentId,
    message,
  })
  if ((status === 200 || status === 201) && (json as { success?: boolean })?.success !== false) {
    return { success: true }
  }
  const d = (json ?? {}) as { error_code?: string }
  if (status === 429 || str(d.error_code) === "daily_dm_limit" || str(d.error_code) === "daily_engagement_cap") {
    return { success: false, raison: "Quota de messages du jour atteint (il se remet à zéro à minuit UTC)." }
  }
  return { success: false, raison: "Message privé impossible : Instagram ne l'autorise qu'une fois, dans les 7 jours suivant le commentaire." }
}

export type PostPublie = { platform: string; postId: string; titre: string; url: string | null; dateIso: string; mediaType: string; mediaUrl?: string | null }

/** URL de post NORMALISÉE pour rattacher l'image gardée à la publication : on compare
 * l'URL donnée à la publication (`results[platform].url`) à l'URL de l'historique
 * (`post_url`), qui peuvent différer sur le protocole, le `www.` ou le `/` final. */
export function normUrlPost(u: string): string {
  try {
    const x = new URL(u)
    return (x.host.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "")).toLowerCase()
  } catch {
    return u.trim().replace(/\/+$/, "").toLowerCase()
  }
}

/** Publications réussies des 60 derniers jours AVEC leur platform_post_id. */
export async function postsPublies(userId: string, nature: NatureProfil = "offre"): Promise<PostPublie[]> {
  const fin = new Date()
  const debut = new Date(fin.getTime() - 60 * 24 * 3600 * 1000)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const q = new URLSearchParams({ profile_username: profilUser(userId, nature), status: "success", start: iso(debut), end: iso(fin), limit: "50" })
  const { status, json } = await appelJson("GET", `/api/uploadposts/history?${q.toString()}`)
  if (status !== 200) return []
  const rows = (json as { history?: unknown[] })?.history
  if (!Array.isArray(rows)) return []
  return rows
    .map((r) => {
      const o = r as Record<string, unknown>
      return {
        platform: str(o.platform),
        postId: str(o.platform_post_id),
        titre: str(o.post_title) || str(o.post_caption),
        url: str(o.post_url) || null,
        dateIso: str(o.upload_timestamp),
        mediaType: str(o.media_type) || str(o.post_type),
      }
    })
    .filter((p) => p.platform && p.postId)
}

export type MessageDM = { id: string; deMoi: boolean; texte: string; dateIso: string }
export type ConversationSocial = {
  id: string
  plateforme: string
  participantId: string
  participant: string
  participantAvatar: string | null
  dernier: string
  nonLu: boolean
  dateIso: string
  messages: MessageDM[]
}

const DM_OK = new Set(["instagram", "facebook", "bluesky", "telegram", "whatsapp"])

function partsDe(conv: Record<string, unknown>): unknown[] {
  return ((conv.participants as { data?: unknown[] })?.data ?? conv.members ?? []) as unknown[]
}

function messagesDe(conv: Record<string, unknown>): MessageDM[] {
  const md = conv.messages as unknown
  const liste = Array.isArray(md) ? md : Array.isArray((md as { data?: unknown[] })?.data) ? (md as { data: unknown[] }).data : []
  const parts = partsDe(conv)
  const moi = parts.find((p) => (p as Record<string, unknown>)?.is_me === true) as Record<string, unknown> | undefined
  const monId = moi ? str(moi.id) || str(moi.did) || str(moi.username) : ""
  return (liste as unknown[])
    .map((m) => {
      const o = m as Record<string, unknown>
      const dir = str(o.direction)
      const from = (o.from ?? o.sender ?? {}) as Record<string, unknown>
      const fromId = str(from.id) || str(from.did) || str(from.username) || str(o.sender_did)
      return {
        id: str(o.id) || str(o.message_id) || `${str(o.created_time)}${fromId}`,
        deMoi: dir ? dir === "out" : monId ? fromId === monId : false,
        texte: str(o.message) || str(o.text),
        dateIso: str(o.created_time) || str(o.sent_at) || str(o.timestamp) || "",
      }
    })
    .filter((m) => m.texte || m.id)
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
}

function participantDe(conv: Record<string, unknown>): { id: string; nom: string; avatar: string | null } {
  const parts = partsDe(conv)
  const autre = (parts.find((p) => (p as Record<string, unknown>)?.is_me !== true) ?? parts[0]) as Record<string, unknown> | undefined
  const p = autre ?? {}
  const id = str(p.id) || str(p.did) || str(p.handle) || str(p.username)
  const nom = str(p.username) || str(p.handle) || str(p.display_name) || str(p.name) || id || "—"
  // Photo du participant « si possible » : upload-post la nomme diversement selon le reseau.
  const avatar =
    str(p.profile_pic) || str(p.profile_picture_url) || str(p.profile_picture) || str(p.profile_image_url) ||
    str(p.avatar) || str(p.avatar_url) || str(p.image) || str(p.picture) ||
    (typeof p.social_images === "string" ? (p.social_images as string) : "")
  return { id, nom, avatar: avatar || null }
}

/** Conversations DM fusionnées sur tous les réseaux connectés qui gèrent les DMs. */
export async function conversationsDM(userId: string, nature: NatureProfil = "offre"): Promise<{ conversations: ConversationSocial[]; plateformes: string[] }> {
  const { reseaux } = await comptesConnectes(userId, nature).catch(() => ({ reseaux: [] as ReseauConnecte[] }))
  const plateformes = reseaux.map((r) => r.plateforme).filter((p) => DM_OK.has(p))
  const lots = await Promise.all(
    plateformes.map(async (platform) => {
      const q = new URLSearchParams({ platform, user: profilUser(userId, nature), limit: "25", messages_limit: "25" })
      const { status, json } = await appelJson("GET", `/api/uploadposts/dms/conversations?${q.toString()}`)
      if (status !== 200) return [] as ConversationSocial[]
      const arr = (json as { conversations?: unknown[] })?.conversations
      if (!Array.isArray(arr)) return []
      return arr
        .map((c) => {
          const o = c as Record<string, unknown>
          const msgs = messagesDe(o)
          const { id: pid, nom, avatar } = participantDe(o)
          return {
            id: str(o.id),
            plateforme: platform,
            participantId: pid,
            participant: nom,
            participantAvatar: avatar,
            dernier: msgs.length ? msgs[msgs.length - 1].texte : "",
            nonLu: typeof o.unread_count === "number" ? o.unread_count > 0 : false,
            dateIso: str(o.updated_time) || str(o.updated_at) || (msgs.length ? msgs[msgs.length - 1].dateIso : ""),
            messages: msgs,
          }
        })
        .filter((c) => c.id)
    }),
  )
  const conversations = lots.flat().sort((a, b) => b.dateIso.localeCompare(a.dateIso))
  return { conversations, plateformes }
}

/** Envoie un DM. `recipientId` = l'identifiant du participant de la conversation. */
export async function envoyerDM(userId: string, platform: string, recipientId: string, message: string, nature: NatureProfil = "offre"): Promise<boolean> {
  const { status } = await appelJson("POST", "/api/uploadposts/dms/send", {
    platform,
    user: profilUser(userId, nature),
    recipient_id: recipientId,
    message,
  })
  return status === 200 || status === 201
}

export type RegleAuto = { id: string; plateforme: string; statut: string; keywords: string[]; message: string }
export type QuotaDM = { plan: string; limite: number; utilise: number; restant: number } | null

/** Règles de réponse automatique (compte entier) + quota DM du jour. */
export async function reglesAuto(userId: string, nature: NatureProfil = "offre"): Promise<{ regles: RegleAuto[]; quota: QuotaDM; actif: boolean }> {
  const q = new URLSearchParams({ profile_username: profilUser(userId, nature) })
  const { status, json } = await appelJson("GET", `/api/uploadposts/autodms/rules?${q.toString()}`)
  if (status !== 200) return { regles: [], quota: null, actif: false }
  const d = (json ?? {}) as { enabled?: boolean; rules?: unknown[]; dm_quota?: Record<string, unknown> }
  const regles = (Array.isArray(d.rules) ? d.rules : [])
    .map((r) => {
      const o = r as Record<string, unknown>
      return {
        id: str(o.rule_id) || str(o.id),
        plateforme: str(o.platform),
        statut: str(o.status),
        keywords: Array.isArray(o.trigger_keywords) ? (o.trigger_keywords as string[]) : [],
        message: str(o.reply_message),
      }
    })
    .filter((r) => r.id)
  const dq = d.dm_quota
  const quota: QuotaDM = dq
    ? {
        plan: str(dq.plan),
        limite: typeof dq.daily_limit === "number" ? dq.daily_limit : 0,
        utilise: typeof dq.used_today === "number" ? dq.used_today : 0,
        restant: typeof dq.remaining === "number" ? dq.remaining : 0,
      }
    : null
  return { regles, quota, actif: d.enabled !== false }
}

/** Crée une règle de réponse auto COMPTE ENTIER (déclencheur = commentaire). */
export async function creerRegleAuto(
  userId: string,
  platform: string,
  keywords: string[],
  message: string,
  nature: NatureProfil = "offre",
): Promise<{ success: boolean; id: string | null }> {
  const corps: Record<string, unknown> = {
    profile_username: profilUser(userId, nature),
    platform,
    triggers: ["comment"],
    reply_message: message,
  }
  if (keywords.length) corps.trigger_keywords = keywords
  const { status, json } = await appelJson("POST", "/api/uploadposts/autodms/rules", corps)
  if (status !== 200 && status !== 201) return { success: false, id: null }
  const d = (json ?? {}) as { success?: boolean; rule?: { rule_id?: string } }
  return { success: d.success !== false, id: d.rule?.rule_id ?? null }
}

/** Supprime une règle de réponse auto. */
export async function supprimerRegleAuto(ruleId: string): Promise<boolean> {
  const { status } = await appelJson("POST", "/api/uploadposts/autodms/rules/delete", { rule_id: ruleId })
  return status === 200 || status === 201
}
