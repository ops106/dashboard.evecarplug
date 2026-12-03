import "server-only";
import { getRecord, listAllRecords, updateRecord } from "./client";
import { isWithinPartnerScope } from "./partner-scope";
import {
  EXTERNAL_VALIDATION_VALIDE,
  PARTENAIRE_FAURIE_RECORD_ID,
  PARTENAIRE_FIELDS,
  PARTENAIRE_ROSSI_RECORD_ID,
  PARTENAIRE_TYPE_APPORTEUR_AFFAIRES,
  PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE,
  PERSONA_INTERNE,
  PERSONA_PARTENAIRE,
  PERSONA_PARTENAIRE_LOCATION,
  PIPELINE_FACTURATION_ENTREPRISE,
  PIPELINE_LOCATION,
  PIPELINE_LOCATION_RECORD_ID,
  QUOTE_STATUS_A_VALIDER,
  TABLE_IDS,
} from "./fields";
import {
  CLIENT_INCONNU,
  type Client,
  type Location,
  mapDemandeRecord,
  mapLieuxName,
  mapPartenaireRecord,
} from "./mappers";
import type {
  AirtableRecord,
  CommerciauxFields,
  ContactFields,
  DemandeFields,
  HistoriqueMouvementFields,
  LieuxFields,
  PartenaireFields,
  PipelineFields,
  ProduitFields,
  UsageLogFields,
} from "./types";

// Cache court plutot que "no-store" : la table Demande (570+ lignes) prend
// plusieurs requetes paginees a recuperer, et le refaire a chaque navigation
// est lent (voire timeout) des que le reseau vers Airtable ralentit. Les
// ecritures (accepter/refuser/formulaires) appellent revalidatePath, donc un
// changement est toujours visible immediatement malgre ce cache.
async function buildPartenaireNameMap(): Promise<Map<string, string>> {
  const records = await listAllRecords<PartenaireFields>(TABLE_IDS.partenaire, {
    revalidate: 30,
  });
  return new Map(records.map((r) => [r.id, mapPartenaireRecord(r).name]));
}

// "Farod" (Partenaire) : certaines societes du pipeline Facturation
// entreprise n'ont pas de bornes connectees a Farod — pour elles,
// /bornes-installees ne doit pas exiger de date de 1ere connexion farod
// (qui ne sera jamais renseignee) pour compter une installation comme active.
export async function getPartnerFarodMap(): Promise<Map<string, "Oui" | "Non">> {
  const records = await listAllRecords<PartenaireFields>(TABLE_IDS.partenaire, { revalidate: 30 });
  return new Map(
    records.filter((r) => r.fields.Farod).map((r) => [r.id, r.fields.Farod as "Oui" | "Non"]),
  );
}

// "Ajouts facturés entreprise" (Partenaire) : certains partenaires n'ont
// jamais d'ajout supplémentaire facturé (devis) — pour eux, "Travaux
// supplémentaires à valider"/"validés" n'ont pas de sens (tableau de bord et
// Historique/Facturation, persona partenaire).
export async function getPartnerAjoutsFacturesMap(): Promise<Map<string, "Oui" | "Non">> {
  const records = await listAllRecords<PartenaireFields>(TABLE_IDS.partenaire, { revalidate: 30 });
  return new Map(
    records
      .filter((r) => r.fields["Ajouts facturés entreprise"])
      .map((r) => [r.id, r.fields["Ajouts facturés entreprise"] as "Oui" | "Non"]),
  );
}

// "Validation externe requise" (Partenaire) : certains partenaires saisissent
// leurs demandes directement sur la plateforme (pas de formulaire en ligne),
// donc rien a verifier cote entreprise — pour eux, "En attente de validation
// par l'entreprise" (tableau de bord) et "Demandes validées" (Historique/
// Facturation, persona partenaire) n'ont pas de sens.
export async function getPartnerExternalValidationRequiredMap(): Promise<Map<string, "Oui" | "Non">> {
  const records = await listAllRecords<PartenaireFields>(TABLE_IDS.partenaire, { revalidate: 30 });
  return new Map(
    records
      .filter((r) => r.fields["Validation externe requise"])
      .map((r) => [r.id, r.fields["Validation externe requise"] as "Oui" | "Non"]),
  );
}

async function buildLieuxNameMap(): Promise<Map<string, string>> {
  const records = await listAllRecords<LieuxFields>(TABLE_IDS.lieux, { revalidate: 30 });
  return new Map(records.map((r) => [r.id, mapLieuxName(r)]));
}

// Utilises uniquement pour enrichir les demandes de Groupe Faurie (voir
// getReferredLocations) — pas de lookup direct sur la Demande pour ces deux
// champs, contrairement au Partenaire/Lieux.
async function buildCommercialNameMap(): Promise<Map<string, string>> {
  const records = await listAllRecords<CommerciauxFields>(TABLE_IDS.commerciaux, { revalidate: 60 });
  return new Map(records.map((r) => [r.id, r.fields.Commercial ?? "Commercial inconnu"]));
}

async function buildProduitNameMap(): Promise<Map<string, string>> {
  const records = await listAllRecords<ProduitFields>(TABLE_IDS.produit, { revalidate: 60 });
  return new Map(records.map((r) => [r.id, r.fields.Produit ?? "Véhicule inconnu"]));
}

// Resout uniquement les Contact ids passes en parametre (jamais toute la
// table, potentiellement tres volumineuse) — utilise pour enrichir les
// demandes de Groupe Rossi avec le contact partenaire qui les a transmises
// (voir getReferredLocations).
async function buildContactNameMap(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const records = await listAllRecords<ContactFields>(TABLE_IDS.contact, {
    revalidate: 30,
    filterByFormula: `OR(${ids.map((id) => `RECORD_ID()="${id}"`).join(",")})`,
  });
  return new Map(
    records.map((r) => [r.id, [r.fields.Prénom, r.fields.Nom].filter(Boolean).join(" ") || "Contact inconnu"]),
  );
}

// 11 lignes fixes (ENTRANT, B2B AT HOME - LOCATION...) : cache plus long,
// n'evolue quasiment jamais.
export async function buildPipelineNameMap(): Promise<Map<string, string>> {
  const records = await listAllRecords<PipelineFields>(TABLE_IDS.pipeline, { revalidate: 300 });
  return new Map(records.map((r) => [r.id, r.fields.Pipeline ?? "Pipeline inconnu"]));
}

export interface PipelineOption {
  id: string;
  name: string;
}

// Pour le select "Pipeline" du formulaire de création de partenaire (voir
// NewPartnerButton/createPartenaireAction) — mêmes 11 lignes que
// buildPipelineNameMap, triées pour l'affichage.
export async function getAllPipelines(): Promise<PipelineOption[]> {
  const names = await buildPipelineNameMap();
  return Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export interface CommercialOption {
  id: string;
  name: string;
}

// Liste des commerciaux selectionnables comme "responsable onboarding" a la
// creation d'un partenaire (voir NewPartnerButton) — un contact de la table
// Commerciaux sans "Lien RDV" n'est pas un vrai commercial (compte
// technique/admin) et est exclu.
export async function getCommercialOptions(): Promise<CommercialOption[]> {
  const records = await listAllRecords<CommerciauxFields>(TABLE_IDS.commerciaux, { revalidate: 60 });
  return records
    .filter((r) => r.fields["Lien RDV"]?.trim())
    .map((r) => ({
      id: r.id,
      name: [r.fields.Prénom, r.fields.Nom].filter(Boolean).join(" ") || r.fields.Commercial || r.id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface OpportunityRecord {
  id: string;
  createdAt?: string;
  partnerId?: string;
  partnerName: string;
  pipelineId?: string;
  pipelineName: string;
  stage?: DemandeFields["Etape de vente"];
}

// Reporting KPI (persona interne) : TOUTES les demandes de la base, tous
// pipelines confondus — contrairement a getAllLocations/getReferredLocations,
// aucun filtre Pipeline ni Partenaire, puisque c'est justement ce qu'on
// eclate ici (opportunites creees par semaine, ouvertes par partenaire ou par
// pipeline). "createdAt" vient du champ Airtable natif "Created" (horodatage
// automatique, jamais modifiable), plus fiable que "Date de la demande"
// (champ metier parfois vide) pour compter des creations reelles.
export async function getAllOpportunities(): Promise<OpportunityRecord[]> {
  const [records, partenaireNames, pipelineNames] = await Promise.all([
    listAllRecords<DemandeFields>(TABLE_IDS.demande, { revalidate: 60 }),
    buildPartenaireNameMap(),
    buildPipelineNameMap(),
  ]);

  return records.map((r): OpportunityRecord => {
    const partnerId = r.fields.Partenaire?.[0];
    const pipelineId = r.fields.Pipeline?.[0];
    return {
      id: r.id,
      createdAt: r.fields.Created,
      partnerId,
      partnerName: (partnerId && partenaireNames.get(partnerId)) || CLIENT_INCONNU,
      pipelineId,
      pipelineName: (pipelineId && pipelineNames.get(pipelineId)) || "Pipeline inconnu",
      stage: r.fields["Etape de vente"],
    };
  });
}

// Nom du contact (Prenom + Nom) par id de Demande — utilise pour joindre le
// client sur l'historique des mouvements locatifs, qui ne lie que la Demande
// et le Partenaire (pas le contact) cote Airtable.
async function buildDemandeContactMap(): Promise<Map<string, string>> {
  const records = await getAllDemandeRecords();
  return new Map(
    records
      .map((r): [string, string] => [r.id, [r.fields.Prénom, r.fields.Nom].filter(Boolean).join(" ")])
      .filter(([, contact]) => contact),
  );
}

async function getAllDemandeRecords() {
  return listAllRecords<DemandeFields>(TABLE_IDS.demande, {
    revalidate: 10,
    filterByFormula: `FIND("${PIPELINE_LOCATION}", ARRAYJOIN({Pipeline})) > 0`,
  });
}

// Les demandes d'ajout supplementaire ("Statut devis") vivent dans un autre
// pipeline ("B2B AT HOME - FACTURATION ENTREPRISE") que celui des locations
// ("B2B AT HOME - LOCATION") — on ne peut donc pas reutiliser
// getAllDemandeRecords/getAllLocations (filtres sur PIPELINE_LOCATION) pour
// les recuperer.
async function getAllQuoteDemandeRecords() {
  return listAllRecords<DemandeFields>(TABLE_IDS.demande, {
    revalidate: 10,
    filterByFormula: `{Statut devis} = "${QUOTE_STATUS_A_VALIDER}"`,
  });
}

// partnerId : scope obligatoire cote serveur pour les sessions "Partenaire
// location" (voir authorize.ts) — ne pas se reposer uniquement sur le
// filtrage cote UI, qui n'empeche pas un appel direct avec un autre id.
// Filtre en JS (par id de record) plutot que via une formule Airtable :
// ARRAYJOIN() sur un champ "link to record" renvoie le NOM des enregistrements
// lies (ex. "Audika"), pas leur id (ex. "recXXXXXXXXXXXXXX") — comparer un id
// a ce nom ne matche jamais rien.
export async function getAllLocations(options?: { partnerId?: string }): Promise<Location[]> {
  const [demandeRecords, partenaireNames, lieuxNames] = await Promise.all([
    getAllDemandeRecords(),
    buildPartenaireNameMap(),
    buildLieuxNameMap(),
  ]);
  const locations = demandeRecords
    .map((r) => mapDemandeRecord(r, partenaireNames, lieuxNames))
    .filter((l) => l.clientName !== CLIENT_INCONNU);
  return options?.partnerId ? locations.filter((l) => isWithinPartnerScope(l.clientId, options.partnerId)) : locations;
}

// Demandes du pipeline "Facturation entreprise" — persona "partenaire_facturation"
// (societes a contrat cadre, facturees a l'usage plutot que locataires de
// bornes). Meme forme que getAllDemandeRecords/getAllLocations, pipeline
// different : alimente Suivi des demandes et Bornes installées pour ce persona.
async function getAllAcquisitionDemandeRecords() {
  return listAllRecords<DemandeFields>(TABLE_IDS.demande, {
    revalidate: 10,
    filterByFormula: `FIND("${PIPELINE_FACTURATION_ENTREPRISE}", ARRAYJOIN({Pipeline})) > 0`,
  });
}

export async function getAllAcquisitionLocations(options?: { partnerId?: string }): Promise<Location[]> {
  const [demandeRecords, partenaireNames, lieuxNames] = await Promise.all([
    getAllAcquisitionDemandeRecords(),
    buildPartenaireNameMap(),
    buildLieuxNameMap(),
  ]);
  const locations = demandeRecords
    .map((r) => mapDemandeRecord(r, partenaireNames, lieuxNames))
    .filter((l) => l.clientName !== CLIENT_INCONNU);
  return options?.partnerId ? locations.filter((l) => isWithinPartnerScope(l.clientId, options.partnerId)) : locations;
}

// Toutes les demandes rattachees a un Partenaire donne, tous pipelines
// confondus — utilise par la persona "Apporteur d'affaires", dont les
// demandes vivent hors du pipeline Location (ex. "ENTRANT") et ne sont donc
// jamais renvoyees par getAllLocations. Pas de filtre par id cote Airtable
// (ARRAYJOIN renvoie des noms, pas des ids) : on filtre par NOM via FIND()
// pour eviter de recuperer la table Demande entiere (qui depasse la limite
// de 2 Mo du cache Next.js et force un aller-retour Airtable complet a
// chaque navigation), puis on filtre en JS par id de Partenaire pour ecarter
// un faux positif de sous-chaine (ex. "Audika" matchant "Audika Groupe").
export async function getReferredLocations(partnerId: string): Promise<Location[]> {
  let partner: AirtableRecord<PartenaireFields> | null;
  try {
    partner = await getRecord<PartenaireFields>(TABLE_IDS.partenaire, partnerId);
  } catch {
    return [];
  }
  const partnerName = mapPartenaireRecord(partner).name;

  const [demandeRecords, partenaireNames, lieuxNames] = await Promise.all([
    listAllRecords<DemandeFields>(TABLE_IDS.demande, {
      revalidate: 10,
      filterByFormula: `FIND("${escapeFormulaString(partnerName)}", ARRAYJOIN({Partenaire})) > 0`,
    }),
    buildPartenaireNameMap(),
    buildLieuxNameMap(),
  ]);
  const locations = demandeRecords
    .map((r) => mapDemandeRecord(r, partenaireNames, lieuxNames))
    .filter((l) => l.clientId === partnerId);
  const fieldsById = new Map(demandeRecords.map((r) => [r.id, r.fields]));

  // Le commercial interne EVE CAR PLUG en charge et le vehicule concerne
  // sont renseignes sur la demande ("Commercial"/"Produit" cote Airtable)
  // uniquement pour Groupe Faurie pour l'instant — enrichi seulement ici
  // plutot que dans mapDemandeRecord (qui resterait vide pour tout le reste
  // de l'app).
  if (partnerId === PARTENAIRE_FAURIE_RECORD_ID) {
    const [commercialNames, produitNames] = await Promise.all([buildCommercialNameMap(), buildProduitNameMap()]);
    return locations.map((l) => {
      const f = fieldsById.get(l.id);
      const commercialId = f?.Commercial?.[0];
      const vehicleId = f?.Produit?.[0];
      return {
        ...l,
        commercial: (commercialId && commercialNames.get(commercialId)) || undefined,
        vehicle: (vehicleId && produitNames.get(vehicleId)) || undefined,
      };
    });
  }

  // Le contact cote partenaire qui a transmis la demande ("Commercial
  // partenaire" cote Airtable) n'est renseigne que pour Groupe Rossi pour
  // l'instant — le lieu correspondant est deja sur location.siteName (champ
  // "Lieux" de la demande, rempli directement pour ce partenaire).
  if (partnerId === PARTENAIRE_ROSSI_RECORD_ID) {
    const referrerIds = [
      ...new Set(
        demandeRecords
          .map((r) => r.fields["Commercial partenaire"]?.[0])
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const referrerNames = await buildContactNameMap(referrerIds);
    return locations.map((l) => {
      const referrerId = fieldsById.get(l.id)?.["Commercial partenaire"]?.[0];
      return { ...l, referrer: (referrerId && referrerNames.get(referrerId)) || undefined };
    });
  }

  return locations;
}

export async function getLocationById(id: string): Promise<Location | null> {
  try {
    const [record, partenaireNames, lieuxNames] = await Promise.all([
      getRecord<DemandeFields>(TABLE_IDS.demande, id),
      buildPartenaireNameMap(),
      buildLieuxNameMap(),
    ]);
    if (!record.fields.Pipeline?.includes(PIPELINE_LOCATION_RECORD_ID)) return null;
    return mapDemandeRecord(record, partenaireNames, lieuxNames);
  } catch {
    return null;
  }
}

// Tableau "Ajouts supplementaires" du tableau de bord : demandes d'un autre
// pipeline que les locations (voir getAllQuoteDemandeRecords), donc pas
// scopees par getAllLocations.
export async function getPendingQuoteRequests(options?: { partnerId?: string }): Promise<Location[]> {
  const [demandeRecords, partenaireNames, lieuxNames] = await Promise.all([
    getAllQuoteDemandeRecords(),
    buildPartenaireNameMap(),
    buildLieuxNameMap(),
  ]);
  const requests = demandeRecords
    .map((r) => mapDemandeRecord(r, partenaireNames, lieuxNames))
    .filter((l) => l.clientName !== CLIENT_INCONNU);
  return options?.partnerId ? requests.filter((l) => isWithinPartnerScope(l.clientId, options.partnerId)) : requests;
}

// Page Facturation/Historique : toutes les demandes ayant un devis d'ajout
// supplementaire (pas seulement celles en attente de validation, contrairement
// a getPendingQuoteRequests), tous statuts confondus. Filtre sur la presence
// du champ "Statut devis" plutot que sur le pipeline "Facturation entreprise"
// — un ajout supplementaire sur un contrat Location existant (ex. Audika)
// reste rattache au pipeline "B2B AT HOME - LOCATION", seul "Statut devis"
// est renseigne (voir aussi getAllQuoteDemandeRecords, meme logique).
async function getAllFacturationDemandeRecords() {
  return listAllRecords<DemandeFields>(TABLE_IDS.demande, {
    revalidate: 10,
    filterByFormula: `{Statut devis} != ""`,
  });
}

export async function getAllFacturationRequests(options?: { partnerId?: string }): Promise<Location[]> {
  const [demandeRecords, partenaireNames, lieuxNames] = await Promise.all([
    getAllFacturationDemandeRecords(),
    buildPartenaireNameMap(),
    buildLieuxNameMap(),
  ]);
  const requests = demandeRecords
    .map((r) => mapDemandeRecord(r, partenaireNames, lieuxNames))
    .filter((l) => l.clientName !== CLIENT_INCONNU);
  return options?.partnerId ? requests.filter((l) => isWithinPartnerScope(l.clientId, options.partnerId)) : requests;
}

// Page Historique : demandes dont la validation externe ("EXTERNAL -
// Validation demande ") a ete acceptee — tous statuts de pipeline confondus,
// meme logique que getAllFacturationDemandeRecords.
async function getAllExternalValidationDemandeRecords() {
  return listAllRecords<DemandeFields>(TABLE_IDS.demande, {
    revalidate: 10,
    filterByFormula: `{EXTERNAL - Validation demande } = "${EXTERNAL_VALIDATION_VALIDE}"`,
  });
}

export async function getAllExternalValidationHistory(options?: { partnerId?: string }): Promise<Location[]> {
  const [demandeRecords, partenaireNames, lieuxNames] = await Promise.all([
    getAllExternalValidationDemandeRecords(),
    buildPartenaireNameMap(),
    buildLieuxNameMap(),
  ]);
  const requests = demandeRecords
    .map((r) => mapDemandeRecord(r, partenaireNames, lieuxNames))
    .filter((l) => l.clientName !== CLIENT_INCONNU);
  return options?.partnerId ? requests.filter((l) => isWithinPartnerScope(l.clientId, options.partnerId)) : requests;
}

// Utilise par validateQuoteAction/refuseQuoteAction : contrairement a
// getLocationById, ne filtre pas sur PIPELINE_LOCATION_RECORD_ID puisque ces
// demandes appartiennent a un autre pipeline.
export async function getQuoteRequestById(id: string): Promise<Location | null> {
  try {
    const [record, partenaireNames, lieuxNames] = await Promise.all([
      getRecord<DemandeFields>(TABLE_IDS.demande, id),
      buildPartenaireNameMap(),
      buildLieuxNameMap(),
    ]);
    return mapDemandeRecord(record, partenaireNames, lieuxNames);
  } catch {
    return null;
  }
}

export async function updateLocation(
  id: string,
  patch: Partial<DemandeFields>,
  options?: { typecast?: boolean },
): Promise<void> {
  await updateRecord<DemandeFields>(TABLE_IDS.demande, id, patch, options);
}

export async function getAllClients(): Promise<Client[]> {
  const [records, pipelineNames] = await Promise.all([
    listAllRecords<PartenaireFields>(TABLE_IDS.partenaire, { revalidate: 30 }),
    buildPipelineNameMap(),
  ]);
  return records
    .map((r) => mapPartenaireRecord(r, pipelineNames))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getClientById(id: string): Promise<Client | null> {
  try {
    const [record, pipelineNames] = await Promise.all([
      getRecord<PartenaireFields>(TABLE_IDS.partenaire, id),
      buildPipelineNameMap(),
    ]);
    return mapPartenaireRecord(record, pipelineNames);
  } catch {
    return null;
  }
}

// Fiche société (/clients/[id]) : un client est soit dans le pipeline
// Location, soit dans Facturation entreprise, jamais les deux — on combine
// les deux sources pour que la fiche fonctionne quelle que soit la persona.
export async function getLocationsByClientId(clientId: string): Promise<Location[]> {
  const [locations, acquisitionLocations] = await Promise.all([getAllLocations(), getAllAcquisitionLocations()]);
  return [...locations, ...acquisitionLocations].filter((l) => l.clientId === clientId);
}

export interface AuthorizedContact {
  id: string;
  email: string;
  name: string;
  role: "interne" | "partenaire_location" | "apporteur_affaire" | "partenaire_facturation";
  // Id du Partenaire lie, pour tout role autre que "interne" — sert a scoper
  // toutes les requetes de donnees a cette seule societe.
  partnerId?: string;
  // Hash PBKDF2 du mot de passe (jamais le mot de passe en clair) —
  // undefined tant que le contact n'a pas encore defini de mot de passe via
  // /login/set-password (voir src/lib/password.ts).
  passwordHash?: string;
}

// Echappe les guillemets/antislashs avant interpolation dans une formule
// Airtable, pour eviter qu'un email malveillant casse le filtre.
function escapeFormulaString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

// Resout le role precis d'un contact dont Persona = "Partenaire" (bucket
// generique, Partenaire lie hors pipeline Location) : distingue apporteur
// d'affaires et societe a contrat cadre (pipeline Facturation entreprise)
// via le Type du Partenaire lie — voir aussi getViewAsContacts.
function resolveGenericPartenaireRole(fields: ContactFields): "apporteur_affaire" | "partenaire_facturation" | null {
  const types = fields["Type de partenariat"] ?? [];
  if (types.includes(PARTENAIRE_TYPE_APPORTEUR_AFFAIRES)) return "apporteur_affaire";
  if (types.includes(PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE)) return "partenaire_facturation";
  return null;
}

// Verifie que l'email correspond a un Contact autorise a se connecter
// (Persona "Interne", "Partenaire location", ou "Partenaire" generique dont
// le Partenaire lie est de Type "Apporteur d'affaires" ou "Société contrat
// cadre"), et renvoie son hash de mot de passe s'il en a defini un (voir
// loginAction / src/lib/password.ts pour la verification).
export async function getAuthorizedContactByEmail(email: string): Promise<AuthorizedContact | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const records = await listAllRecords<ContactFields>(TABLE_IDS.contact, {
    cache: "no-store",
    filterByFormula: `AND(LOWER(TRIM({Email})) = "${escapeFormulaString(normalized)}", OR(
      {Persona} = "${PERSONA_INTERNE}",
      {Persona} = "${PERSONA_PARTENAIRE_LOCATION}",
      AND({Persona} = "${PERSONA_PARTENAIRE}", OR(
        FIND("${PARTENAIRE_TYPE_APPORTEUR_AFFAIRES}", ARRAYJOIN({Type de partenariat})) > 0,
        FIND("${PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE}", ARRAYJOIN({Type de partenariat})) > 0
      ))
    ))`,
  });

  const record = records[0];
  if (!record) return null;

  const name = [record.fields.Prénom, record.fields.Nom].filter(Boolean).join(" ") || normalized;

  const passwordHash = record.fields["Mot de passe (hash)"] || undefined;

  if (record.fields.Persona === PERSONA_PARTENAIRE_LOCATION) {
    const partnerId = record.fields.Partenaire?.[0];
    // Persona "Partenaire location" sans Partenaire lie : donnee incoherente
    // cote Airtable, on refuse l'acces plutot que de risquer un scope vide
    // (qui pourrait etre interprete comme "voir tout" plus loin dans le code).
    if (!partnerId) return null;
    return { id: record.id, email: normalized, name, role: "partenaire_location", partnerId, passwordHash };
  }

  if (record.fields.Persona === PERSONA_PARTENAIRE) {
    const partnerId = record.fields.Partenaire?.[0];
    const role = resolveGenericPartenaireRole(record.fields);
    if (!partnerId || !role) return null;
    return { id: record.id, email: normalized, name, role, partnerId, passwordHash };
  }

  return { id: record.id, email: normalized, name, role: "interne", passwordHash };
}

// Ecrit le hash du mot de passe defini via /login/set-password. Jamais
// appele avec le mot de passe en clair (voir src/lib/password.ts).
export async function setContactPassword(contactId: string, passwordHash: string): Promise<void> {
  await updateRecord<ContactFields>(TABLE_IDS.contact, contactId, { "Mot de passe (hash)": passwordHash });
}

export interface ViewAsContact {
  id: string;
  email: string;
  name: string;
  role: "partenaire_location" | "apporteur_affaire" | "partenaire_facturation";
  partnerId: string;
  partnerName: string;
}

// Utilise par la persona "Interne" pour "voir comme" un partenaire location,
// un apporteur d'affaires ou une societe a contrat cadre donnee (memes
// pages, meme scope que si ce contact etait connecte) — sans se connecter a
// sa place. Les contacts sans email ou sans Partenaire lie sont ignores
// (donnee incoherente, ne peuvent de toute facon pas se connecter eux-memes,
// voir getAuthorizedContactByEmail).
export async function getViewAsContacts(): Promise<ViewAsContact[]> {
  const [records, partenaireNames] = await Promise.all([
    listAllRecords<ContactFields>(TABLE_IDS.contact, {
      revalidate: 60,
      filterByFormula: `OR(
        {Persona} = "${PERSONA_PARTENAIRE_LOCATION}",
        AND({Persona} = "${PERSONA_PARTENAIRE}", OR(
          FIND("${PARTENAIRE_TYPE_APPORTEUR_AFFAIRES}", ARRAYJOIN({Type de partenariat})) > 0,
          FIND("${PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE}", ARRAYJOIN({Type de partenariat})) > 0
        ))
      )`,
    }),
    buildPartenaireNameMap(),
  ]);

  const contacts: ViewAsContact[] = [];
  for (const record of records) {
    const partnerId = record.fields.Partenaire?.[0];
    const email = record.fields.Email?.trim().toLowerCase();
    if (!partnerId || !email) continue;
    const name = [record.fields.Prénom, record.fields.Nom].filter(Boolean).join(" ") || email;
    const role =
      record.fields.Persona === PERSONA_PARTENAIRE_LOCATION
        ? "partenaire_location"
        : resolveGenericPartenaireRole(record.fields);
    if (!role) continue;
    contacts.push({
      id: record.id,
      email,
      name,
      role,
      partnerId,
      partnerName: partenaireNames.get(partnerId) ?? "Société inconnue",
    });
  }

  return contacts.sort(
    (a, b) => a.partnerName.localeCompare(b.partnerName) || a.name.localeCompare(b.name),
  );
}

export async function getViewAsContactByEmail(email: string): Promise<ViewAsContact | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const contacts = await getViewAsContacts();
  return contacts.find((c) => c.email === normalized) ?? null;
}

export interface ApporteurPartnerOption {
  id: string;
  name: string;
}

// Societes "Apporteur d'affaires" — utilise pour completer le filtre Societe
// de la page Suivi des demandes (interne), qui ne liste sinon que les
// partenaires du pipeline Location (voir getAllLocations).
export async function getApporteurPartners(): Promise<ApporteurPartnerOption[]> {
  const records = await listAllRecords<PartenaireFields>(TABLE_IDS.partenaire, {
    revalidate: 60,
    filterByFormula: `{Type} = "${PARTENAIRE_TYPE_APPORTEUR_AFFAIRES}"`,
  });
  return records
    .map((r) => ({ id: r.id, name: mapPartenaireRecord(r).name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface PartnerCommissionInfo {
  commission: number;
  potentialCommission: number;
}

// Montants de commission d'un apporteur d'affaires — deja calcules par des
// formules sur sa fiche Partenaire ("Commission" = deja acquise sur les
// demandes installees, "Potentiel de commission" = si celles en cours
// aboutissent) : lus tels quels plutot que recalcules, pour rester coherents
// avec la source de verite (et avec "Commission exeption", un ajustement
// manuel qu'on ne pourrait pas reconstituer cote app).
export async function getPartnerCommissionInfo(partnerId: string): Promise<PartnerCommissionInfo | null> {
  try {
    const record = await getRecord<PartenaireFields>(TABLE_IDS.partenaire, partnerId);
    return {
      commission: record.fields["Commission"] ?? 0,
      potentialCommission: record.fields["Potentiel de commission"] ?? 0,
    };
  } catch {
    return null;
  }
}

// Formulaire "Nouvelle demande" du persona Apporteur d'affaires : Airtable
// pre-calcule le snippet d'embed Fillout (div + script) adapte au partenaire
// (identifiants de pipeline/partenaire deja injectes dans les data-attributes)
// — voir PARTENAIRE_FIELDS.embedFormulaire. Rendu tel quel par FilloutEmbedForm.
export async function getPartnerEmbedHtml(partnerId: string): Promise<string | null> {
  try {
    const record = await getRecord<PartenaireFields>(TABLE_IDS.partenaire, partnerId);
    return record.fields[PARTENAIRE_FIELDS.embedFormulaire] ?? null;
  } catch {
    return null;
  }
}

export interface MovementLogRecord {
  id: string;
  summary: string;
  clientId?: string;
  clientName: string;
  contact?: string;
  type?: HistoriqueMouvementFields["Type de mouvement"];
  action?: HistoriqueMouvementFields["Action"];
  oldStatus?: string;
  newStatus?: string;
  detail?: string;
  actor: string;
  actorRole?: HistoriqueMouvementFields["Rôle de l'auteur"];
  date?: string;
}

// Onglet "Historique" de la page Mouvements locatifs. Filtre en JS (par id
// de record) comme getAllLocations — meme raison (ARRAYJOIN renvoie des noms,
// pas des ids).
export async function getMovementHistory(options?: { partnerId?: string }): Promise<MovementLogRecord[]> {
  const [records, partenaireNames, demandeContacts] = await Promise.all([
    listAllRecords<HistoriqueMouvementFields>(TABLE_IDS.historiqueMouvements, {
      revalidate: 10,
      sort: [{ field: "Date", direction: "desc" }],
    }),
    buildPartenaireNameMap(),
    buildDemandeContactMap(),
  ]);

  const entries = records.map((r): MovementLogRecord => {
    const clientId = r.fields.Partenaire?.[0];
    const demandeId = r.fields.Demande?.[0];
    return {
      id: r.id,
      summary: r.fields["Résumé"] ?? "",
      clientId,
      clientName: (clientId && partenaireNames.get(clientId)) || "Société inconnue",
      contact: demandeId ? demandeContacts.get(demandeId) : undefined,
      type: r.fields["Type de mouvement"],
      action: r.fields.Action,
      oldStatus: r.fields["Ancien statut"],
      newStatus: r.fields["Nouveau statut"],
      detail: r.fields["Détail"],
      actor: r.fields["Effectué par"] ?? "—",
      actorRole: r.fields["Rôle de l'auteur"],
      date: r.fields.Date,
    };
  });

  return options?.partnerId ? entries.filter((e) => isWithinPartnerScope(e.clientId, options.partnerId)) : entries;
}

export interface UsageLogEntry {
  id: string;
  summary: string;
  action?: UsageLogFields["Action"];
  feature?: UsageLogFields["Fonctionnalité"];
  actor: string;
  actorRole?: UsageLogFields["Rôle"];
  detail?: string;
  date?: string;
}

// Page KPI utilisation : journal des clics sur les actions
// métier clés (voir usage-log.ts), réservé au persona interne.
export async function getUsageLog(): Promise<UsageLogEntry[]> {
  const records = await listAllRecords<UsageLogFields>(TABLE_IDS.journalUtilisation, {
    revalidate: 30,
    sort: [{ field: "Date", direction: "desc" }],
  });

  return records.map((r) => ({
    id: r.id,
    summary: r.fields["Résumé"] ?? "",
    action: r.fields.Action,
    feature: r.fields["Fonctionnalité"],
    actor: r.fields.Utilisateur ?? "Inconnu",
    actorRole: r.fields["Rôle"],
    detail: r.fields["Détail"],
    date: r.fields.Date,
  }));
}

