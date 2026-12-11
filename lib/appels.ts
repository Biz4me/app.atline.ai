/**
 * LES NEUF APPELS.
 *
 * Il n'y a pas trente-trois entraînements. Il y a NEUF appels, et le reste
 * sont des variables qu'on injecte dedans. C'est ce que fait un distributeur
 * dans la vraie vie, validé par Patrice le 20 octobre 2026.
 *
 * Deux axes, et ils suffisent : QUI tu appelles (un prospect ou un
 * partenaire), et OÙ IL EN EST. Le second existait déjà en base sous la forme
 * de deux colonnes, `prospectStage` et `partnerStage` — rien ne s'en servait
 * pour choisir un entraînement.
 *
 * 🔴 CE QUI ÉTAIT DÉSORDONNÉ. La colonne `phase` rangeait 18 scénarios sur 33
 * dans « SUIVI », qui voulait dire en réalité « tout ce qui n'est pas une
 * invitation » : dix objections, trois présentations, une technique de
 * closing, et quatre vrais suivis. Deux confusions à l'origine :
 *
 *   · Une PRÉSENTATION n'est pas un suivi — c'est le rendez-vous lui-même.
 *   · Une OBJECTION n'est pas une phase, c'est un MOMENT. Elle tombe pendant
 *     une invitation, une présentation, un closing ou un appel à un
 *     partenaire. La traiter comme une phase est précisément ce qui forçait
 *     ces dix scénarios dans « SUIVI ».
 *
 * On ne jette rien : tout est rangé, et les objections deviennent la variable
 * `objection`, injectable dans les appels 2 à 8.
 */

export type Qui = 'prospect' | 'partenaire'

export type Appel = {
  id: string
  qui: Qui
  /** La valeur de `prospectStage` ou `partnerStage` qui IMPOSE cet appel. */
  etape: string
  titre: string
  /** Ce qu'on vient chercher. Une seule chose, sinon ce n'est pas un appel. */
  ask: string
  /** Comment on sait que c'est gagné. Observable, pas une impression. */
  reussiSi: string
  /** La compétence que cet appel travaille en premier. */
  competence: string
}

export const APPELS: Appel[] = [
  {
    id: 'prise-contact',
    qui: 'prospect',
    etape: 'NOUVEAU',
    titre: 'La prise de contact',
    ask: "Le droit de le rappeler.",
    reussiSi: "Il t'a donné un moment, ou il t'a posé une question.",
    competence: 'invitation',
  },
  {
    id: 'invitation',
    qui: 'prospect',
    etape: 'INVITATION',
    titre: "L'invitation",
    ask: "Un oui DATÉ, vers une destination précise.",
    reussiSi: "Il y a un jour et une heure, pas « on en reparle ».",
    competence: 'invitation',
  },
  {
    id: 'presentation',
    qui: 'prospect',
    etape: 'PRESENTATION',
    titre: 'La présentation',
    ask: "Qu'il voie, et qu'il réagisse.",
    reussiSi: "Il pose une question pratique, ou il parle de lui au futur.",
    competence: 'presentation',
  },
  {
    id: 'suivi',
    qui: 'prospect',
    etape: 'SUIVI',
    titre: 'Le suivi',
    ask: "Lui faire franchir UNE étape. Pas la signature.",
    reussiSi: "Le pas suivant est nommé, et il est daté.",
    competence: 'suivi',
  },
  {
    id: 'closing',
    qui: 'prospect',
    etape: 'CLOSING',
    titre: 'Le closing',
    ask: "Le oui, et le pack qui correspond à son objectif.",
    reussiSi: "Il s'inscrit, ou il dit précisément ce qui le retient encore.",
    competence: 'conclusion',
  },
  {
    id: 'demarrage',
    qui: 'partenaire',
    etape: 'DEMARRAGE',
    titre: 'Le démarrage, 48 à 72 h',
    ask: "Un premier rendez-vous daté, et sa liste de noms commencée.",
    reussiSi: "La session de lancement est dans vos deux agendas.",
    // 🔴 `duplication` ET PAS `demarrage`. La compétence « Démarrage 72 h »
    // enseigne ce que fait quelqu'un QUI VIENT DE DÉMARRER — « je viens de me
    // lancer dans une activité qui me passionne ». Ici c'est l'inverse : tu
    // es le parrain, et c'est l'autre qui démarre. Vu à l'écran le 20 octobre,
    // l'aide proposait à Patrice d'annoncer son propre lancement à une
    // filleule qu'il appelait pour lancer la sienne. Mauvais côté du
    // téléphone — et rien dans un build ne pouvait le dire.
    competence: 'duplication',
  },
  {
    id: 'formation',
    qui: 'partenaire',
    etape: 'FORMATION',
    titre: 'Ses premiers appels, avec toi',
    ask: "Qu'il FASSE devant toi — pas que tu fasses à sa place.",
    reussiSi: "C'est lui qui a parlé, et c'est lui qui a appuyé sur envoyer.",
    competence: 'duplication',
  },
  {
    id: 'rythme',
    qui: 'partenaire',
    etape: 'ACTIF',
    titre: 'Le suivi de rythme',
    ask: "Le remettre en mouvement, sur un seul cran daté.",
    reussiSi: "Il repart avec une action précise pour cette semaine.",
    competence: 'duplication',
  },
  {
    id: 'posture',
    qui: 'partenaire',
    etape: 'LEADER',
    titre: 'La posture de coach',
    ask: "Qu'il coache à son tour, au lieu de tout faire lui-même.",
    reussiSi: "Il nomme qui il va accompagner, et comment.",
    competence: 'leadership',
  },
]

export const APPEL_PAR_ID = new Map(APPELS.map((a) => [a.id, a]))

/**
 * 🔴 L'ORDRE DU TUNNEL, ÉCRIT ICI ET PAS DÉDUIT DE L'ENUM.
 *
 * `ProspectStage` vaut en base NOUVEAU → INVITATION → SUIVI → CLOSING →
 * PRESENTATION : `PRESENTATION` a été ajouté en dernier et se retrouve donc
 * APRÈS `CLOSING` dans l'ordre de tri de PostgreSQL. C'est faux — on présente
 * avant de conclure.
 *
 * Recréer un type enum PostgreSQL pour le réordonner toucherait une colonne
 * utilisée partout, pour un gain nul : on écrit l'ordre vrai ici, et tout ce
 * qui trie passe par cette table.
 */
export const ORDRE_PROSPECT = ['NOUVEAU', 'INVITATION', 'PRESENTATION', 'SUIVI', 'CLOSING']
export const ORDRE_PARTENAIRE = ['DEMARRAGE', 'FORMATION', 'ACTIF', 'LEADER']

export const rangDansLeTunnel = (qui: Qui, etape: string | null): number => {
  if (!etape) return -1
  const ordre = qui === 'prospect' ? ORDRE_PROSPECT : ORDRE_PARTENAIRE
  return ordre.indexOf(etape)
}

/**
 * LE RANGEMENT DES 33 SCÉNARIOS.
 *
 * En code et pas en base : c'est de la STRUCTURE, elle se relit, se compare
 * et se corrige dans un diff. Un scénario ajouté plus tard sans être rangé
 * ici n'est pas perdu pour autant — il retombe sur sa `phase` (voir
 * `appelDuScenario`), il reste simplement hors des appels imposés.
 */
export const RANGEMENT: Record<string, string> = {
  // 1 — La prise de contact : on n'invite à rien encore, on ouvre une porte.
  brise_glace: 'prise-contact',
  pitch_45s: 'prise-contact',

  // 2 — L'invitation. Six façons de demander la même chose.
  marche_chaud: 'invitation',
  marche_froid: 'invitation',
  invitation_directe_rouge: 'invitation',
  invitation_indirecte_jaune: 'invitation',
  invitation_super_indirecte: 'invitation',
  profil_vert: 'invitation',

  // 3 — La présentation. Rangée en « SUIVI » jusqu'ici, alors que c'est le
  //     rendez-vous lui-même et pas ce qui vient après.
  one_on_one_bleu: 'presentation',
  presentation_domicile: 'presentation',
  recrutement_commercial: 'presentation',

  // 4 — Le suivi, le vrai : faire avancer d'une étape.
  suivi_j3: 'suivi',
  relance_valeur: 'suivi',
  pas_maintenant_vert: 'suivi',
  prospect_fantome: 'suivi',

  // 5 — Le closing. L'étape qui décide de tout n'avait qu'UN scénario (la
  //     technique de l'échelle) jusqu'au 20 octobre. Trois écrits depuis les
  //     leçons « IMPLIQUER », « Poser les bonnes questions de conclusion » et
  //     « Proposer le pack adapté à ses objectifs ».
  echelle_1_10: 'closing',
  closing_micro_oui: 'closing',
  closing_choix_pack: 'closing',
  closing_hesite_signer: 'closing',

  // 6 — Le démarrage du nouveau partenaire.
  demarrage_filleul: 'demarrage',

  // 7 — Ses premiers appels, avec toi. L'étape entre « il a démarré » et « il
  //     est actif » n'avait AUCUN scénario : l'appel était annoncé et
  //     injouable. C'est le point de contrôle qui l'a crié.
  formation_premier_appel: 'formation',
  formation_veut_que_tu_parles: 'formation',
  formation_premier_non: 'formation',

  // 8 — Le rythme : quelqu'un qui ralentit, doute, ou décroche.
  filleul_abandon: 'rythme',
  filleul_inactif: 'rythme',
  filleul_retrouver_pourquoi: 'rythme',
  promouvoir_evenement: 'rythme',

  // 9 — La posture de coach.
  coaching_leader: 'posture',
  posture_coach: 'posture',

  // ── LES OBJECTIONS — pas un appel, une VARIABLE ────────────────────────
  // Elles tombent pendant n'importe lequel des appels 2 à 8. Les ranger comme
  // une phase est ce qui a gonflé « SUIVI » à 18 scénarios.
  objection_pyramide: 'objection',
  objection_temps: 'objection',
  objection_argent: 'objection',
  objection_pas_vendeur: 'objection',
  objection_echec_precedent: 'objection',
  objection_conjoint: 'objection',
  objection_trop_beau: 'objection',
  objection_reflexion: 'objection',
  objection_confiance: 'objection',
  objection_connait_personne: 'objection',
}

/** Le repli quand un scénario n'a pas été rangé : sa vieille phase. */
const PAR_PHASE: Record<string, string> = {
  INVITATION: 'invitation',
  SUIVI: 'suivi',
  DEMARRAGE: 'demarrage',
  COACHING: 'rythme',
}

export function appelDuScenario(slug: string, phase: string | null): string | null {
  return RANGEMENT[slug] ?? (phase ? (PAR_PHASE[phase] ?? null) : null)
}

/**
 * LES CINQ DESTINATIONS D'UNE INVITATION.
 *
 * C'est la dimension qui manquait complètement : les huit invitations du
 * catalogue varient par marché, par style et par couleur DISC, et AUCUNE par
 * ce vers quoi on invite. Or c'est exactement ce qui change la fin de l'appel,
 * le moment où on demande.
 *
 * Une variable, pas cinq scénarios de plus : la structure de l'appel est la
 * même (le lien, la curiosité, le créneau), seul l'ask change.
 *
 * 🔴 `outil` ne figurait pas dans la liste dictée, et c'est pourtant celle que
 * les leçons martèlent — « ton seul but est d'obtenir un oui pour regarder un
 * outil tiers OU pour un rendez-vous ». C'est la première invitation d'un
 * débutant, celle qui ne demande aucune compétence. Ajoutée après validation.
 */
export type Destination = { id: string; titre: string; ask: string }

export const DESTINATIONS: Destination[] = [
  {
    id: 'outil',
    titre: 'Une vidéo',
    ask: "Qu'il regarde une vidéo de 8 à 18 minutes, avec un retour daté.",
  },
  {
    id: 'conference',
    titre: 'Une conférence téléphonique',
    ask: "Qu'il se connecte à l'appel, à une heure précise.",
  },
  {
    id: 'physique',
    titre: 'Un rendez-vous',
    ask: "Qu'il bloque un créneau, en face à face.",
  },
  {
    id: 'trois',
    titre: 'Un rendez-vous à trois',
    ask: "Qu'il accepte de rencontrer ton parrain avec toi.",
  },
  {
    id: 'reunion',
    titre: 'Une réunion',
    ask: "Qu'il vienne voir, au milieu d'autres gens.",
  },
]

export const DESTINATION_PAR_ID = new Map(DESTINATIONS.map((d) => [d.id, d]))

/**
 * QUEL APPEL S'IMPOSE POUR CE CONTACT.
 *
 * 🔴 `kind` TRANCHE AVANT L'ÉTAPE. Un contact peut porter les deux colonnes à
 * la fois — Mélanie est `prospectStage: INVITATION` ET `partnerStage:
 * DEMARRAGE`, parce que les deux axes sont orthogonaux et qu'on ne remet pas
 * à zéro l'historique de prospection quand quelqu'un signe. Ce qu'on regarde,
 * c'est ce qu'elle EST aujourd'hui : une partenaire.
 */
export function appelPourContact(c: {
  kind: string
  prospectStage: string | null
  partnerStage: string | null
}): Appel | null {
  const partenaire = c.kind === 'PARTENAIRE'
  const etape = partenaire ? c.partnerStage : c.prospectStage
  if (!etape) return null
  const qui: Qui = partenaire ? 'partenaire' : 'prospect'
  return APPELS.find((a) => a.qui === qui && a.etape === etape) ?? null
}
