export interface DemandeFields {
  Contact?: string;
  Partenaire?: string[];
  Lieux?: string[];
  Pipeline?: string[];
  // Id numerique (en texte) de l'opportunite Sellsy correspondante — voir
  // "Lien opportunité" (formule construite a partir de ce champ) et
  // notifyRequestDecision, qui le transmet au scenario Make pour faire
  // avancer l'etape Sellsy quand un devis est valide.
  "Opportunity ID"?: string;
  // Horodatage automatique Airtable (jamais modifiable) — plus fiable que
  // "Date de la demande" (champ metier, parfois vide ou saisi a la main)
  // pour compter les opportunites reellement creees a une date donnee.
  Created?: string;
  Nom?: string;
  Prénom?: string;
  Téléphone?: string;
  Email?: string;
  Adresse?: string;
  "Code postal"?: string;
  Ville?: string;
  "Adresse complète"?: string;
  "Date de la demande"?: string;
  Statut?: "Open" | "Won" | "Lost" | "Late" | "Cancelled" | "Closed";
  "Etape de vente"?:
    | "01. Demande reçue"
    | "02. Client contacté"
    | "03. Visite technique en cours"
    | "04. Documents techniques reçus"
    | "05. Devis envoyé / Autorisation d’intervention envoyée"
    | "06. Devis validé / Autorisation d’intervention validée"
    | "07. Chantier en cours"
    | "08. Installation terminée"
    | "09. Projet annulé";
  "Type de client"?: "Particulier" | "Professionnel";
  "Nombre de bornes"?: "Une borne" | "Plusieurs bornes";
  "Type de courant"?: "monophase" | "triphase" | "Non définie";
  "Puissance de borne"?: "7.4" | "22" | "11" | "0" | "3.7";
  "Modèle de borne"?: "Alfen mono rfid" | "Autel 3G" | "Autre" | "Autel mono sans 3G";
  "Nb point de charge"?: number;
  "N° Borne"?: string;
  "Centre de cout"?: string;
  "Nouvelle adresse (Location)"?: string;
  "Nouveau CP (Location)"?: string;
  "Nouvelle Ville (Location)"?: string;
  "Statut modification adresse (Location)"?:
    | "En attente"
    | "Validé"
    | "Chantier en cours"
    | "Terminé"
    | "Refusé";
  "Statut résiliation (Location)"?:
    | "Nouvelle demande"
    | "Acceptée"
    | "En cours de desinstallation"
    | "Résilié"
    | "Refusé";
  "Date demande arrêt"?: string;
  "Date Installation terminée"?: string;
  "Date Projet annulé"?: string;
  // string libre : de nouvelles entites peuvent etre creees a la volee via
  // typecast (voir validateExternalRequestAction), en plus des choix connus
  // (Sogeca, Elivie, Asdia, Audika, E Horus, Audika Groupe, Santé & Cie,
  // Alliance Soins, Urgence Med).
  "Entité partenaire"?: string;
  "Date de chantier"?: string;
  "Date de premiere connexion faroad"?: string;
  "EXTERNAL - Validation demande "?: "A valider" | "Validé" | "Refusé";
  // Remplis par validateExternalRequestAction/validateExternalRequestWithDurationAction/
  // validateExternalRequestSimpleAction, que ce soit le partenaire ou l'equipe
  // interne qui valide ("voir comme partenaire") — voir aussi logUsage.
  "Date de validation (demande externe)"?: string;
  "Validé par (demande externe)"?: string;
  "Statut devis"?: "A valider" | "Validé" | "Refusé";
  "Lien du devis"?: string;
  "Raison refus devis"?: string;
  "Montant du devis entreprise"?: number;
  "Date de validation du devis"?: string;
  "Validé par (devis)"?: string;
  "Durée d'engagement"?: "2 ans" | "3 ans";
  // Lookup (tableau, meme pour un lien simple) sur le champ Email de la
  // table Commerciaux via le champ "Commercial" — permet d'alerter le
  // commercial en charge de la demande dans les webhooks Make.
  "Email (from Commercial)"?: string[];
  // Lien vers la table Commerciaux (voir CommerciauxFields) et vers la table
  // Produit (voir ProduitFields) — remplis uniquement pour Groupe Faurie
  // (voir PARTENAIRE_FAURIE_RECORD_ID), pas de lookup direct donc resolus via
  // buildCommercialNameMap/buildProduitNameMap dans queries.ts.
  Commercial?: string[];
  Produit?: string[];
  // Lien vers la table Contact : le contact côté partenaire qui a transmis
  // la demande — rempli uniquement pour Groupe Rossi (voir
  // PARTENAIRE_ROSSI_RECORD_ID), distinct du champ "Commercial" ci-dessus.
  "Commercial partenaire"?: string[];
}

// Table "Commerciaux" : commerciaux internes EVE CAR PLUG. Un contact sans
// "Lien RDV" n'est pas un vrai commercial (ex. compte technique/admin) — voir
// getCommercialOptions, qui filtre dessus pour le formulaire de creation de
// partenaire.
export interface CommerciauxFields {
  Commercial?: string;
  Prénom?: string;
  Nom?: string;
  Email?: string;
  Téléphone?: string;
  "Lien RDV"?: string;
}

// Table "Produit" : vehicules concernes par une demande (Groupe Faurie
// uniquement pour l'instant). Seul le champ primaire nous interesse ici.
export interface ProduitFields {
  Produit?: string;
}

// Forme d'une piece jointe Airtable (champ "attachment") telle que renvoyee
// par l'API — on ne lit jamais que "url" (pour la re-televerser vers le CMS)
// et jamais "thumbnails".
export interface AirtableAttachment {
  id: string;
  url: string;
  filename: string;
  size: number;
  type: string;
}

export interface PartenaireFields {
  "Nom de l'entreprise"?: string;
  "Email principal"?: string;
  Type?: string;
  // Lien vers la table Pipeline (voir mapPartenaireRecord/getAllClients) —
  // deux partenaires du meme Type peuvent etre sur des pipelines differents
  // (ex. B2B AT HOME - LOCATION vs FACTURATION ENTREPRISE).
  Pipeline?: string[];
  // Lien vers la table Commerciaux (voir CommerciauxFields) — commercial
  // responsable de l'onboarding, choisi a la creation (voir
  // createPartenaireAction/NewPartnerButton). Facultatif.
  "Commercial attribué"?: string[];
  // Champs formule (apporteurs d'affaires) : calcules par Airtable a partir
  // du nombre de demandes installees/en cours et de "Commission / borne" —
  // jamais recalcules cote app, juste lus tels quels.
  "Commission"?: number;
  "Potentiel de commission"?: number;
  // Snippet HTML (div + script Fillout) pre-calcule par Airtable selon le
  // Type du partenaire (apporteur d'affaires ou societe contrat cadre) — voir
  // getPartnerEmbedHtml.
  "EMBED partenaire (Real)"?: string;
  // "Non" : ce partenaire n'a pas de bornes connectees a Farod (societes a
  // contrat cadre sans monitoring) — voir getPartnerFarodMap, utilise par
  // /bornes-installees pour ne pas exiger de date de 1ere connexion farod.
  Farod?: "Oui" | "Non";
  // "Non" : ce partenaire n'a pas d'ajouts supplementaires factures (devis) —
  // voir getPartnerAjoutsFacturesMap, masque "Travaux supplementaires a
  // valider"/"valides" sur son tableau de bord et sa page Historique.
  "Ajouts facturés entreprise"?: "Oui" | "Non";
  // "Non" : ce partenaire saisit ses demandes directement sur la plateforme
  // (pas de formulaire en ligne, donc rien a verifier cote entreprise) — voir
  // getPartnerExternalValidationRequiredMap, masque "En attente de validation
  // par l'entreprise" (tableau de bord) et "Demandes validees" (Historique/
  // Facturation).
  "Validation externe requise"?: "Oui" | "Non";
  // Champs rollup Airtable, utilises tels quels sur /clients plutot que de
  // recalculer a partir des locations (voir mapPartenaireRecord) :
  // - "Demandes installées" : nombre a l'etape "Installation terminee".
  // - "Total des demandes" : toutes demandes confondues (tous statuts).
  "Demandes installées"?: number;
  "Total des demandes"?: number;
  // Texte libre, une entité par ligne (marques/filiales du partenaire —
  // ex. Audika a plusieurs entités) — purement informatif pour l'instant,
  // voir createPartenaireAction. Aucune autre partie de l'app n'en depend
  // encore (la popup de validation externe derive toujours ses options de
  // l'historique des demandes, voir entitiesByClient).
  "Entités"?: string;
  // Cases a cocher (Apporteur d'affaires uniquement) : active le choix
  // "commercial"/"produit" sur le formulaire Fillout du partenaire — voir
  // "Commercial partenaire"/"Produit" sur Demande. Coche aujourd'hui
  // uniquement pour Groupe Rossi.
  "Ajout commercial"?: boolean;
  "Ajout produit"?: boolean;
  // Logo + traçabilité de la page CMS (cms.evecarplug.com) créée par le
  // scénario Make "CMS - Créer page partenaire (VG)" à la création du
  // partenaire — voir createPartenaireAction.
  Logo?: AirtableAttachment[];
  "CMS Slug"?: string;
  "CMS Page ID"?: string;
  // Contenu facultatif de la page CMS (si vide, le site reprend ses textes
  // par défaut) — un seul bloc de champs par section de la page, voir
  // createPartenaireAction qui les assemble pour le webhook Make. Les listes
  // (Étapes/FAQ) sont au format "une ligne par élément, Label | Texte".
  "CMS SEO Titre"?: string;
  "CMS SEO Description"?: string;
  "CMS Hero Titre"?: string;
  "CMS Hero Texte"?: string;
  "CMS Hero CTA"?: string;
  "CMS Hero CTA Mobile"?: string;
  "CMS Hero Image Alt"?: string;
  "CMS Support Titre"?: string;
  "CMS Support Texte"?: string;
  "CMS Support Image Alt"?: string;
  "CMS Étapes Titre"?: string;
  "CMS Étapes CTA"?: string;
  "CMS Étapes Liste"?: string;
  "CMS FAQ Titre"?: string;
  "CMS FAQ Liste"?: string;
  "CMS Contact Titre"?: string;
  "CMS Contact Texte"?: string;
  "CMS CTA Final Titre"?: string;
  "CMS CTA Final Bouton"?: string;
  "CMS CTA Final Bouton Mobile"?: string;
}

// Table "Pipeline" (11 lignes : ENTRANT, B2B AT HOME - LOCATION, etc.) — le
// champ primaire "Pipeline" contient le nom, utilise pour resoudre le
// Pipeline lie d'une Demande (voir getAllOpportunities).
export interface PipelineFields {
  Pipeline?: string;
}

export interface ContactFields {
  Nom?: string;
  Prénom?: string;
  Email?: string;
  // Champ formule : "Interne" (aucun Partenaire lié), "Partenaire location"
  // ou "Partenaire" selon le pipeline du Partenaire lié.
  Persona?: string;
  Partenaire?: string[];
  // Lookup du champ Type du Partenaire lié (ex. "Apporteur d'affaires",
  // "Société contrat cadre") — distingue les sous-categories du bucket
  // générique Persona = "Partenaire".
  "Type de partenariat"?: string[];
  // Hash PBKDF2 (jamais le mot de passe en clair) — voir src/lib/password.ts.
  "Mot de passe (hash)"?: string;
}

export interface LieuxFields {
  "Nom du site"?: string;
}

export interface HistoriqueMouvementFields {
  "Résumé"?: string;
  Demande?: string[];
  Partenaire?: string[];
  "Type de mouvement"?: "Déménagement" | "Résiliation";
  Action?: "Nouvelle demande" | "Progression" | "Refus";
  "Ancien statut"?: string;
  "Nouveau statut"?: string;
  "Détail"?: string;
  "Effectué par"?: string;
  "Rôle de l'auteur"?: "Interne" | "Partenaire location";
  Date?: string;
}

// Table "Journal d'utilisation" : trace chaque clic sur une action métier clé
// (voir usage-log.ts) pour la page KPI utilisation.
export interface UsageLogFields {
  "Résumé"?: string;
  Action?:
    | "Créer demande déménagement"
    | "Accepter déménagement"
    | "Refuser déménagement"
    | "Changer statut déménagement (liste)"
    | "Créer demande résiliation"
    | "Accepter résiliation"
    | "Refuser résiliation"
    | "Changer statut résiliation (liste)"
    | "Valider demande externe"
    | "Refuser demande externe"
    | "Valider devis"
    | "Refuser devis"
    | "Ajouter date connexion Farod"
    | "Connexion"
    | "Créer partenaire";
  "Fonctionnalité"?:
    | "Déménagement"
    | "Résiliation"
    | "Validation externe"
    | "Devis"
    | "Connexion Farod"
    | "Connexion"
    | "Partenaire";
  Utilisateur?: string;
  "Rôle"?: "Interne" | "Partenaire location" | "Apporteur d'affaires" | "Société contrat cadre";
  "Détail"?: string;
  Date?: string;
}

export interface AirtableRecord<TFields> {
  id: string;
  createdTime: string;
  fields: TFields;
}

export interface AirtableListResponse<TFields> {
  records: AirtableRecord<TFields>[];
  offset?: string;
}
