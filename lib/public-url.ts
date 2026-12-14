// Base publique des liens envoyés aux utilisateurs (mails de confirmation,
// redirections post-clic). Découplée de NEXTAUTH_URL — qui est l'origine servie +
// les callbacks OAuth Google, sur app.atline.ai, et qu'on ne doit PAS changer.
// L'identité produit est coach.atline.ai (app → 301 → coach). Surchageable par env
// (PUBLIC_APP_URL) le jour où une transition l'exige.
export const PUBLIC_URL = process.env.PUBLIC_APP_URL || "https://coach.atline.ai"
