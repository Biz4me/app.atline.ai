
/**
 * LA FICHE D'UNE PERSONNE — une seule déclaration, lue par l'écran ET par
 * l'écriture.
 *
 * ── 🔴 POURQUOI UNE DÉCLARATION ET PAS DU JSX ─────────────────────────────
 *
 * L'écran doit savoir quoi afficher, dans quel ordre, avec quelles valeurs
 * possibles. L'action d'écriture doit savoir quels champs elle accepte et
 * quelles valeurs sont permises. **Ce sont les mêmes deux questions.**
 *
 * Écrites en deux endroits, elles divergent : un champ ajouté à l'écran et
 * oublié dans l'action échoue au premier enregistrement ; un champ retiré de
 * l'écran mais laissé dans l'action reste écrivable par qui connaît son nom.
 * Le second défaut ne se voit JAMAIS à l'usage. C'est la leçon de
 * `COMPETENCE_DE_L_ETAPE` et de `DESTINATIONS`, appliquée aux champs.
 *
 * ── 🧭 L'ORDRE N'EST PLUS CELUI DES MOMENTS, C'EST CELUI DU RYTHME ─────────
 *
 * Jusqu'au 18 novembre 2026, cinq blocs titrés suivaient trois « moments » du
 * distributeur : *je dois la joindre*, *quoi lui dire*, *j'apprends quelque
 * chose*. Patrice a trouvé l'axe plus juste : **« il y a les choses que l'on
 * renseigne une fois et les choses qui évoluent »**.
 *
 * C'est meilleur parce que ça décrit le RYTHME d'une rangée, pas sa nature.
 * Le prénom, l'adresse et le métier se remplissent une bonne fois, dans une
 * séance ; l'étape et la note sont ce pour quoi on revient. Un rangement par
 * nature mélangeait les deux, donc chaque visite retraversait tout.
 *
 * Et **les titres sont partis** : *« les champs parlent d'eux-mêmes »*. Cinq
 * en-têtes au-dessus de rangées déjà étiquetées, c'était chaque libellé écrit
 * deux fois. Les groupes se disent par une RESPIRATION, pas par un mot.
 *
 * ── ⚠️ CE QUE L'APP MESURE N'EST PAS CE QU'ON RENSEIGNE ───────────────────
 *
 * Le troisième groupe n'existe que parce que la relecture l'a imposé :
 * `exposures` et `lastContact` sont écrits par `journaliser()`, au retour d'un
 * geste, quand la personne a répondu. Les laisser modifiables invitait à
 * taper un chiffre que l'app possède — **et le prochain échange l'écrasait
 * sans un mot**. Ils se lisent, ils ne se saisissent pas.
 */

export type Nature = 'texte' | 'tel' | 'mail' | 'liste' | 'date' | 'entier' | 'long' | 'etiquettes'

/**
 * LES TROIS GROUPES, dans l'ordre où l'écran les pose.
 *
 * 🔴 `titre` EST NUL POUR LES DEUX PREMIERS, et ce n'est pas un oubli : ils se
 * séparent par un blanc. Le troisième en porte un, et c'est le seul endroit
 * où un en-tête gagne encore sa place — **rien dans « Dernier échange » ne
 * prévient qu'on ne le tape pas**, alors qu'un libellé de champ suffit
 * partout ailleurs.
 */
export const GROUPES = [
  { cle: 'unefois', titre: null, mesure: false },
  { cle: 'evolue', titre: null, mesure: false },
  /**
   * 🔴 CE GROUPE A QUITTÉ L'ONGLET « INFOS » LE 18 NOVEMBRE 2026.
   *
   * Patrice, capture à l'appui : *« c'est des chiffres vivants, donc dans la
   * fiche »*. Il a raison et je l'avais mal rangé : « Dernier échange » et
   * « Expositions » ne sont pas des informations qu'on RENSEIGNE, ce sont des
   * faits qui bougent. Leur place est dans le portrait, en tête de l'onglet
   * Fiche, pas au bas d'un formulaire.
   *
   * ⚠️ IL RESTE DÉCLARÉ ICI QUAND MÊME, et ce n'est pas un oubli : c'est lui
   * qui tient `estMesure()`, donc l'interdiction d'ouvrir ces deux rangées en
   * saisie. Le retirer de la liste rendrait les deux champs modifiables à la
   * première occasion où quelqu'un les réafficherait quelque part.
   */
  { cle: 'mesure', titre: 'Ce que l’app compte pour toi', mesure: true },
] as const

export type CleGroupe = (typeof GROUPES)[number]['cle']

export type Champ = {
  /** Le nom de la colonne en base. C'est aussi la clé envoyée à l'action. */
  cle: string
  label: string
  nature: Nature
  groupe: CleGroupe
  /** Pour `liste` : le vocabulaire fermé, et le SEUL endroit où il est écrit. */
  options?: { valeur: string; libelle: string }[]
  /** Ce qu'on affiche à la place du vide. Jamais « — » tout seul. */
  vide?: string
}

/**
 * 🔴 LA SOURCE UNIQUE DE « ÇA NE SE SAISIT PAS ». L'écran, « Ce qui manque »
 * et le compteur de l'onglet le lisent tous ici. Écrit trois fois, un seul
 * oubli rendrait une rangée modifiable là où les deux autres la disent
 * mesurée — et personne ne le verrait avant qu'une valeur tapée disparaisse.
 */
export const estMesure = (c: Champ): boolean =>
  (GROUPES.find((g) => g.cle === c.groupe)?.mesure ?? false)

export const CIVILITES = [
  { valeur: 'HOMME', libelle: 'Monsieur' },
  { valeur: 'FEMME', libelle: 'Madame' },
]

export const MARCHES = [
  { valeur: 'CHAUD', libelle: 'Chaud — je la connais bien' },
  { valeur: 'TIEDE', libelle: 'Tiède — on s’est déjà parlé' },
  { valeur: 'FROID', libelle: 'Froid — on ne se connaît pas' },
]

/**
 * ── 🔴 LES QUATRE COULEURS DE SCHREITER, ET PAS CELLES DU DISC GÉNÉRIQUE ──
 *
 * Atline suit **Tom « Big Al » Schreiter**, *Les quatre couleurs de
 * personnalités*. Lu dans le livre le 18 novembre 2026 :
 *
 *   · **Jaune** — « Aider ». Nourricier, prend soin, réconforte.
 *   · **Bleu** — la fête. Extraverti, bavard, les grands groupes.
 *   · **Vert** — explications détaillées et logiques. Organisé, données.
 *   · **Rouge** — prendre les rênes. Résultats, compétition.
 *
 * ⚠️ IL EXISTE UNE AUTRE CONVENTION, incompatible, celle du DISC « des
 * formateurs » : Jaune l'enthousiasme, Vert la stabilité, Bleu l'analyse.
 * **C'est elle que ce fichier portait**, et c'est elle qui m'a eu.
 *
 * ── 🔴 CE QUE ÇA A COÛTÉ, ET CE QU'IL FAUT EN RETENIR ─────────────────────
 *
 * `app.atline.ai` — l'app des distributeurs — portait la table de Schreiter
 * dans six fichiers. J'y ai lu « une erreur cohérente » et j'ai inversé les
 * six, puis **tourné 21 contacts réels en base**. Tout était faux ; tout a
 * été défait (`scripts/disc-rotation.ts --inverse`).
 *
 * 🧭 Six fichiers d'accord entre eux, c'était la marque d'une convention
 * TENUE. **Quand le code est constant et qu'une source extérieure le
 * contredit, c'est la source qu'il faut vérifier d'abord.** Il a suffi de
 * demander le livre.
 */
export const COULEURS = [
  { valeur: 'ROUGE', libelle: 'Rouge — décide vite, veut du résultat' },
  { valeur: 'BLEU', libelle: 'Bleu — sociable, aime les gens et le mouvement' },
  { valeur: 'VERT', libelle: 'Vert — analytique, veut des faits et du détail' },
  { valeur: 'JAUNE', libelle: 'Jaune — aide les autres, sans aucune pression' },
]

export const TYPES = [
  { valeur: 'PROSPECT', libelle: 'Prospect' },
  { valeur: 'CLIENT', libelle: 'Client' },
  { valeur: 'PARTENAIRE', libelle: 'Partenaire' },
]

export const ORIGINES = [
  { valeur: 'CONNAISSANCE', libelle: 'Connaissance' },
  { valeur: 'FAMILLE', libelle: 'Famille' },
  { valeur: 'REFERE', libelle: 'Référé par quelqu’un' },
  { valeur: 'EVENEMENT', libelle: 'Événement' },
  { valeur: 'INSTAGRAM', libelle: 'Instagram' },
  { valeur: 'FACEBOOK', libelle: 'Facebook' },
  { valeur: 'LINKEDIN', libelle: 'LinkedIn' },
  { valeur: 'TIKTOK', libelle: 'TikTok' },
  { valeur: 'PAGE_CAPTURE', libelle: 'Page de capture' },
  { valeur: 'CAMPAGNE_EMAIL', libelle: 'Campagne e-mail' },
  { valeur: 'RDV_INBOUND', libelle: 'Rendez-vous entrant' },
  { valeur: 'BOT_WHATSAPP', libelle: 'Bot WhatsApp' },
  { valeur: 'BOT_TELEGRAM', libelle: 'Bot Telegram' },
  { valeur: 'IMPORT', libelle: 'Import' },
  { valeur: 'MANUEL', libelle: 'Saisi à la main' },
]

/**
 * LES ÉTAPES, PAR POPULATION.
 *
 * 🔴 Reprises telles quelles de l'ajout d'un nom : trois suites distinctes.
 * Un prospect parcourt un tunnel, un client une fidélité, un partenaire une
 * montée en autonomie. Les mélanger rangerait un partenaire parmi les
 * prospects, et tout le plan du jour en découle.
 */
export const ETAPES_PAR_TYPE: Record<string, { valeur: string; libelle: string }[]> = {
  PROSPECT: [
    { valeur: 'NOUVEAU', libelle: 'Nouveau' },
    { valeur: 'INVITATION', libelle: 'Invitation' },
    { valeur: 'PRESENTATION', libelle: 'Présentation' },
    { valeur: 'SUIVI', libelle: 'Suivi' },
    { valeur: 'CLOSING', libelle: 'Closing' },
  ],
  CLIENT: [
    { valeur: 'C_NOUVEAU', libelle: 'Nouveau client' },
    { valeur: 'C_PREMIERE', libelle: 'Première commande' },
    { valeur: 'C_REGULIER', libelle: 'Régulier' },
    { valeur: 'C_AMBASSADEUR', libelle: 'Ambassadeur' },
  ],
  PARTENAIRE: [
    { valeur: 'DEMARRAGE', libelle: 'Démarrage' },
    { valeur: 'FORMATION', libelle: 'Formation' },
    { valeur: 'ACTIF', libelle: 'Actif' },
    { valeur: 'LEADER', libelle: 'Leader' },
  ],
}

/** La colonne qui porte le stade, selon la population. */
export const COLONNE_ETAPE: Record<string, string> = {
  PROSPECT: 'prospectStage',
  CLIENT: 'clientStage',
  PARTENAIRE: 'partnerStage',
}

/**
 * 🔴 `etape` N'EST PAS DANS CETTE LISTE, et c'est voulu : ses valeurs
 * dépendent de la population, donc elle se construit au moment du rendu. Lui
 * donner des options figées ici proposerait « Ambassadeur » sur un prospect.
 */
export const CHAMPS: Champ[] = [
  /* ── ① CE QU'ON RENSEIGNE UNE FOIS ─────────────────────────────────────
   *
   * 🔴 LA CIVILITÉ EN PREMIER, et c'est Patrice qui l'a placée là. J'avais
   * mis le prénom en tête par réflexe de formulaire. Mais la civilité est ce
   * qui DÉCIDE du reste : c'est elle qui donne « Monsieur »/« Madame », et
   * c'est elle qui accorde les phrases que l'app écrit sur cette personne.
   * Un accord faux se voit partout et ne se corrige qu'ici.
   */
  { cle: 'gender', label: 'Civilité', nature: 'liste', groupe: 'unefois', options: CIVILITES },
  { cle: 'firstName', label: 'Prénom', nature: 'texte', groupe: 'unefois' },
  { cle: 'lastName', label: 'Nom', nature: 'texte', groupe: 'unefois' },

  /**
   * 🔴 « AUTRE NUMÉRO » A ÉTÉ RETIRÉ LE 18 NOVEMBRE 2026, et la mesure l'a
   * tranché : **1 contact sur 44** en portait un — Sophie Laurent, un numéro
   * de démo inventé (`+33 1 44 55 66 77`), comme son premier. Zéro usage réel
   * pour une rangée payée par tout le monde, sur chaque fiche.
   *
   * ⚠️ LA COLONNE RESTE EN BASE, avec sa valeur. On retire un CHAMP de
   * l'écran, on ne détruit pas une donnée : ré-ouvrir cette rangée est une
   * ligne, et rien n'aura été perdu entre-temps.
   *
   * 🧭 Et la correspondance d'import « téléphone 2 » est partie avec. Garder
   * l'écriture sans la lecture ferait une donnée qu'on enregistre et que plus
   * aucun écran ne montre — le trou noir exact qu'on a retiré ailleurs.
   */
  { cle: 'phone', label: 'Téléphone', nature: 'tel', groupe: 'unefois' },
  { cle: 'email', label: 'E-mail', nature: 'mail', groupe: 'unefois' },

  /**
   * 🔴 LES CINQ RANGÉES D'ADRESSE SE SUIVENT, DANS L'ORDRE D'UNE ENVELOPPE :
   * adresse, complément, code postal, ville, pays. C'est l'ordre dans lequel
   * une adresse se lit à voix haute, donc celui dans lequel on la vérifie —
   * décidé le 16 novembre 2026 et **tenu par une sonde**. Ne pas les
   * disperser : la recherche d'adresse remplit les cinq d'un coup, et des
   * champs qui se remplissent ensemble doivent se voir ensemble.
   *
   * ⚠️ « Rue » est devenu « Adresse » le 18 novembre, demandé par Patrice.
   * Le mot juste : la rangée accepte aussi un lieu-dit ou une boîte postale,
   * et la recherche y écrit une ligne entière, pas un nom de rue.
   */
  { cle: 'address', label: 'Adresse', nature: 'texte', groupe: 'unefois' },
  { cle: 'address2', label: 'Complément', nature: 'texte', groupe: 'unefois' },
  { cle: 'postal', label: 'Code postal', nature: 'texte', groupe: 'unefois' },
  { cle: 'city', label: 'Ville', nature: 'texte', groupe: 'unefois' },
  { cle: 'country', label: 'Pays', nature: 'texte', groupe: 'unefois' },

  { cle: 'profession', label: 'Métier', nature: 'texte', groupe: 'unefois' },
  { cle: 'education', label: 'Formation', nature: 'texte', groupe: 'unefois' },
  { cle: 'source', label: 'Où je l’ai rencontrée', nature: 'liste', groupe: 'unefois', options: ORIGINES },
  { cle: 'birthDate', label: 'Anniversaire', nature: 'date', groupe: 'unefois' },
  /**
   * 🧭 LA COULEUR DISC FERME LE GROUPE, en charnière. C'est le seul fait qui
   * ne change jamais **et** qui change ta façon d'agir : il appartient au
   * « une fois », et il annonce ce qui suit.
   */
  { cle: 'personality', label: 'Couleur DISC', nature: 'liste', groupe: 'unefois', options: COULEURS },

  /* ── ② CE QUI ÉVOLUE — ce pour quoi on revient ────────────────────────── */
  /**
   * 🔴 « ELLE EST » COLLÉ À « ÉTAPE », et ça règle un défaut sans une ligne
   * de garde : les choix d'Étape DÉPENDENT de la population (un prospect et
   * un partenaire n'ont pas les mêmes). Séparées par deux rangées, comme
   * avant, on pouvait ouvrir Étape sans avoir dit qui elle est — et le
   * déroulant proposait les étapes de l'ancienne réponse.
   *
   * ⚠️ `etape` n'est pas déclarée ici : ses options se construisent au rendu,
   * voir le commentaire au-dessus. Elle se glisse juste après `kind`, et
   * l'écran en est responsable.
   */
  { cle: 'kind', label: 'Elle est', nature: 'liste', groupe: 'evolue', options: TYPES },
  { cle: 'market', label: 'Marché', nature: 'liste', groupe: 'evolue', options: MARCHES },
  { cle: 'tags', label: 'Étiquettes', nature: 'etiquettes', groupe: 'evolue' },
  { cle: 'note', label: 'Note', nature: 'long', groupe: 'evolue', vide: 'Ce qu’aucune case ne tient.' },

  /* ── ③ CE QUE L'APP MESURE — en lecture seule ─────────────────────────── */
  { cle: 'lastContact', label: 'Dernier échange', nature: 'date', groupe: 'mesure' },
  { cle: 'exposures', label: 'Expositions', nature: 'entier', groupe: 'mesure' },
]

export const champDe = (cle: string): Champ | undefined => CHAMPS.find((c) => c.cle === cle)

/** Ce qu'une fiche rend à l'écran. Le TYPE vit ici, avec la déclaration des
 *  champs : le composant client le nomme, et il ne doit pas pour autant
 *  importer le module qui parle à la base. */
export type Fiche = {
  id: string
  prenom: string
  nom: string
  nomComplet: string
  initiales: string
  kind: string
  /** La valeur BRUTE de chaque champ, prête pour l'éditeur. '' = non renseigné. */
  valeurs: Record<string, string>
  /** Les étiquettes, à part : c'est une liste, pas une chaîne. */
  etiquettes: string[]
  /** L'étape courante et les étapes permises pour SA population. */
  etape: { valeur: string; options: { valeur: string; libelle: string }[] }
}
