import { Prisma } from '@prisma/client'
import { db } from '@/lib/db'

/**
 * SUPPRESSION DE COMPTE = ANONYMISATION DU NŒUD.
 *
 * 🔴 En MLM, la personne est un NŒUD dans les structures des AUTRES :
 * parrainages, placements, commissions pointent sur elle, et les downlines des
 * autres en dépendent. On NE supprime donc PAS la ligne `User` — on la GARDE,
 * scrubbée, pour ne casser aucune structure tierce ni aucun calcul de
 * commission. Décision validée le 10 décembre 2026.
 *
 * Conséquence heureuse : comme la ligne survit, AUCUNE des ~60 relations vers
 * User ne lève de violation de clé étrangère. C'est précisément ce qui cassait
 * l'ancienne suppression (`user.delete()` jetait sur les relations sans
 * cascade, et le `catch` renvoyait un faux « delete_failed »).
 *
 * Ce que fait cette passe (PASSE 1) :
 *   1. COUPER l'accès : jetons mobiles, sessions, comptes OAuth, jetons de
 *      réinitialisation et de vérification.
 *   2. EFFACER les données personnelles portées par la ligne User : identité,
 *      coordonnées, position, photo, bio, réseaux, profil de coaching.
 *   3. POSER UNE PIERRE TOMBALE sur email ET username — qui servent AUSSI à se
 *      connecter (le username est le code d'affiliation public) — pour rendre
 *      le compte injoignable, + `passwordHash` à null et `lockedUntil` au loin.
 *
 * 🔴 PASSE 2, À FAIRE (avec soin des cascades enfant + test sur base jetable
 * via `scripts/migration.sh`) : purger le CONTENU possédé — conversations du
 * coach, contacts, progression de formation, contenus Nova… Non requis pour
 * dé-identifier et verrouiller le compte (le store veut ça), mais nécessaire
 * pour une hygiène RGPD complète. Ne PAS toucher aux tables structurelles
 * (UserReferral, AtlineReferral, Placement, AtlineCommission, MlmEvent).
 */
export async function anonymiserCompte(userId: string): Promise<void> {
  const pierre = `supprime_${userId}`
  await db.$transaction([
    // 1. Couper tout accès.
    db.account.deleteMany({ where: { userId } }),
    db.session.deleteMany({ where: { userId } }),
    db.mobileRefreshToken.deleteMany({ where: { userId } }),
    db.passwordResetToken.deleteMany({ where: { userId } }),
    db.emailVerificationToken.deleteMany({ where: { userId } }),
    // 2 + 3. Scrubber la ligne, poser la pierre tombale, verrouiller.
    db.user.update({
      where: { id: userId },
      data: {
        email: `${pierre}@comptes.supprimes.atline`,
        username: pierre,
        passwordHash: null,
        emailVerified: null,
        status: 'INACTIVE',
        lockedUntil: new Date('2999-01-01T00:00:00.000Z'),
        hubVisible: false,
        firstName: 'Compte',
        lastName: 'supprimé',
        phone: null,
        phone2: null,
        gender: null,
        address: null,
        address2: null,
        postal: null,
        city: null,
        lat: null,
        lng: null,
        photoUrl: null,
        bio: null,
        birthDate: null,
        profession: null,
        education: null,
        personality: null,
        // Champs Json nullables : `Prisma.DbNull` met un VRAI NULL SQL (un
        // `null` simple est refusé par le typage Prisma sur un champ Json).
        socials: Prisma.DbNull,
        coaching: Prisma.DbNull,
      },
    }),
  ])
}
