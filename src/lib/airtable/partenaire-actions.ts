"use server";

import { revalidatePath } from "next/cache";
import { createRecord, getRecord, uploadAttachment } from "./client";
import { PARTENAIRE_TYPE_APPORTEUR_AFFAIRES, PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE, TABLE_IDS } from "./fields";
import type { CommerciauxFields, ContactFields, PartenaireFields } from "./types";
import { getSessionUser } from "@/lib/session";
import { logUsage } from "./usage-log";
import { notifyCreatePartnerPage, type CmsPartnerData } from "@/lib/cms-partner-webhook";
import { notifyPartnerOnboardingEmail } from "@/lib/partner-onboarding-webhook";
import { createPasswordResetToken } from "@/lib/password-reset-token";

const PARTENAIRE_TYPES = [PARTENAIRE_TYPE_APPORTEUR_AFFAIRES, PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE] as const;

// Champ "Logo" (attachment) de la table Partenaire — identifiant de champ
// (pas son nom) requis par l'endpoint dedie d'upload de piece jointe, voir
// uploadAttachment.
const PARTENAIRE_LOGO_FIELD_ID = "fldZSPBTWjcMchbF4";

// Zippe les lignes du formulaire de contacts (plusieurs inputs partageant le
// même name, voir NewPartnerButton) et ne garde que les lignes où au moins un
// champ a été renseigné.
function parseContactRows(formData: FormData): Pick<ContactFields, "Prénom" | "Nom" | "Email">[] {
  const prenoms = formData.getAll("contactPrenom").map((v) => String(v).trim());
  const noms = formData.getAll("contactNom").map((v) => String(v).trim());
  const emails = formData.getAll("contactEmail").map((v) => String(v).trim());
  return prenoms
    .map((prenom, i) => ({ Prénom: prenom, Nom: noms[i] ?? "", Email: emails[i] ?? "" }))
    .filter((c) => c.Prénom || c.Nom || c.Email);
}

// "/partenaires/<slug>/" sur le CMS — minuscules, tirets, sans accents.
function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Zippe les lignes dynamiques (+ ajouter un élément, voir RowList dans
// NewPartnerButton) d'une liste à 2 colonnes — étapes ou FAQ — et ne garde
// que les lignes où au moins un champ a été renseigné.
function parseRows(
  formData: FormData,
  nameA: string,
  nameB: string,
  keyA: string,
  keyB: string,
): Record<string, string>[] {
  const a = formData.getAll(nameA).map((v) => String(v).trim());
  const b = formData.getAll(nameB).map((v) => String(v).trim());
  return a
    .map((valueA, i) => ({ [keyA]: valueA, [keyB]: b[i] ?? "" }))
    .filter((row) => row[keyA] || row[keyB]);
}

// Ne garde que les champs renseignés d'une section de la page CMS — renvoie
// undefined si la section est entièrement vide, pour que Strapi reprenne ses
// textes par défaut plutôt que de recevoir une section "vide".
function cleanSection<T extends Record<string, string | undefined>>(obj: T): Partial<T> | undefined {
  const entries = Object.entries(obj)
    .filter(([, v]) => v && v.trim())
    .map(([k, v]) => [k, (v as string).trim()]);
  return entries.length > 0 ? (Object.fromEntries(entries) as Partial<T>) : undefined;
}

function field(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

// Réservé à l'équipe interne (page /clients) — crée directement le Partenaire
// dans Airtable, sans passer par un formulaire Fillout. Le Pipeline choisi
// déterminera le persona de ses futurs contacts (voir mapPartenaireRecord)
// et la colonne dans laquelle il apparaît sur /clients. Déclenche aussi la
// création de sa page sur le CMS vitrine (voir notifyCreatePartnerPage).
export async function createPartenaireAction(formData: FormData): Promise<void> {
  const session = await getSessionUser();
  if (session?.role !== "interne") throw new Error("Non autorisé");

  const nom = field(formData, "nom");
  const type = field(formData, "type");
  const pipelineId = field(formData, "pipelineId");
  const commercialId = field(formData, "commercialId");
  const entites = field(formData, "entites")
    .split("\n")
    .map((e) => e.trim())
    .filter(Boolean);
  const contacts = parseContactRows(formData);
  const logo = formData.get("logo");

  if (!nom) throw new Error("Le nom de l'entreprise est requis.");
  if (!PARTENAIRE_TYPES.includes(type as (typeof PARTENAIRE_TYPES)[number])) {
    throw new Error("Type de partenaire invalide.");
  }
  if (!(logo instanceof File) || logo.size === 0) {
    throw new Error("Le logo est requis.");
  }
  // Necessaire pour envoyer le mail d'onboarding (voir
  // notifyPartnerOnboardingEmail plus bas) — defense en profondeur, deja
  // garanti cote formulaire par RowList minRows=1 + champs required.
  if (contacts.length === 0 || !contacts[0].Prénom || !contacts[0].Email) {
    throw new Error("Un contact (prénom + email) est requis — il recevra le mail d'accès.");
  }

  // Contenu facultatif de la page CMS — voir CmsPartnerData.
  const seo = cleanSection({ title: field(formData, "seoTitle"), description: field(formData, "seoDescription") });
  const hero = cleanSection({
    title: field(formData, "heroTitle"),
    text: field(formData, "heroText"),
    cta: field(formData, "heroCta"),
    mobileCta: field(formData, "heroMobileCta"),
    imageAlt: field(formData, "heroImageAlt"),
  });
  const support = cleanSection({
    title: field(formData, "supportTitle"),
    text: field(formData, "supportText"),
    imageAlt: field(formData, "supportImageAlt"),
  });
  const contactSection = cleanSection({ title: field(formData, "contactTitle"), text: field(formData, "contactText") });
  const finalCta = cleanSection({
    title: field(formData, "finalCtaTitle"),
    cta: field(formData, "finalCtaCta"),
    mobileCta: field(formData, "finalCtaMobileCta"),
  });
  const stepsHeader = cleanSection({ title: field(formData, "stepsTitle"), cta: field(formData, "stepsCta") });
  const stepsItems = parseRows(formData, "stepLabel", "stepText", "label", "text");
  const faqHeader = cleanSection({ title: field(formData, "faqTitle") });
  const faqItems = parseRows(formData, "faqQuestion", "faqAnswer", "title", "text");

  const fields: PartenaireFields = {
    "Nom de l'entreprise": nom,
    Type: type,
  };
  if (pipelineId) fields.Pipeline = [pipelineId];
  if (commercialId) fields["Commercial attribué"] = [commercialId];
  if (entites.length > 0) fields["Entités"] = entites.join("\n");
  // "Ajout commercial"/"Ajout produit" : n'a de sens que pour un apporteur
  // d'affaires (voir Partenaire.Contact/Produit, utilisé aujourd'hui
  // uniquement par Groupe Rossi) — ignoré pour une société à contrat cadre
  // même si les cases étaient cochées côté client avant un changement de Type.
  if (type === PARTENAIRE_TYPE_APPORTEUR_AFFAIRES) {
    if (formData.get("ajoutCommercial") === "on") fields["Ajout commercial"] = true;
    if (formData.get("ajoutProduit") === "on") fields["Ajout produit"] = true;
  }
  // Stockés tels quels sur Airtable, que l'envoi au CMS réussisse ou non.
  if (seo?.title) fields["CMS SEO Titre"] = seo.title;
  if (seo?.description) fields["CMS SEO Description"] = seo.description;
  if (hero?.title) fields["CMS Hero Titre"] = hero.title;
  if (hero?.text) fields["CMS Hero Texte"] = hero.text;
  if (hero?.cta) fields["CMS Hero CTA"] = hero.cta;
  if (hero?.mobileCta) fields["CMS Hero CTA Mobile"] = hero.mobileCta;
  if (hero?.imageAlt) fields["CMS Hero Image Alt"] = hero.imageAlt;
  if (support?.title) fields["CMS Support Titre"] = support.title;
  if (support?.text) fields["CMS Support Texte"] = support.text;
  if (support?.imageAlt) fields["CMS Support Image Alt"] = support.imageAlt;
  if (stepsHeader?.title) fields["CMS Étapes Titre"] = stepsHeader.title;
  if (stepsHeader?.cta) fields["CMS Étapes CTA"] = stepsHeader.cta;
  if (stepsItems.length > 0) {
    fields["CMS Étapes Liste"] = stepsItems.map((s) => `${s.label} | ${s.text}`).join("\n");
  }
  if (faqHeader?.title) fields["CMS FAQ Titre"] = faqHeader.title;
  if (faqItems.length > 0) {
    fields["CMS FAQ Liste"] = faqItems.map((f) => `${f.title} | ${f.text}`).join("\n");
  }
  if (contactSection?.title) fields["CMS Contact Titre"] = contactSection.title;
  if (contactSection?.text) fields["CMS Contact Texte"] = contactSection.text;
  if (finalCta?.title) fields["CMS CTA Final Titre"] = finalCta.title;
  if (finalCta?.cta) fields["CMS CTA Final Bouton"] = finalCta.cta;
  if (finalCta?.mobileCta) fields["CMS CTA Final Bouton Mobile"] = finalCta.mobileCta;

  const partenaire = await createRecord<PartenaireFields>(TABLE_IDS.partenaire, fields);

  const createdContacts = await Promise.all(
    contacts.map((contact) =>
      createRecord<ContactFields>(TABLE_IDS.contact, { ...contact, Partenaire: [partenaire.id] }),
    ),
  );

  const logoBuffer = Buffer.from(await logo.arrayBuffer());
  const [logoAttachment] = await uploadAttachment(partenaire.id, PARTENAIRE_LOGO_FIELD_ID, {
    base64: logoBuffer.toString("base64"),
    contentType: logo.type || "image/png",
    filename: logo.name || "logo.png",
  });

  const strapiData: CmsPartnerData = {
    name: nom,
    slug: slugify(nom),
    seo,
    hero,
    support,
    contact: contactSection,
    finalCta,
  };
  if (stepsHeader || stepsItems.length > 0) {
    strapiData.steps = { ...stepsHeader, ...(stepsItems.length > 0 ? { items: stepsItems } : {}) };
  }
  if (faqHeader || faqItems.length > 0) {
    strapiData.faq = { ...faqHeader, ...(faqItems.length > 0 ? { items: faqItems } : {}) };
  }

  await notifyCreatePartnerPage({
    partenaireRecordId: partenaire.id,
    logoUrl: logoAttachment.url,
    logoFileName: logoAttachment.filename,
    strapiData,
  });

  // Mail d'onboarding — envoye au premier contact renseigne, s'il y en a un
  // (voir doc "Onboarding partenaires"). Le commercial est facultatif : sans
  // lui, la carte "kick-off" et la signature nominative sont omises (voir
  // buildHtml dans partner-onboarding-webhook.ts).
  const mainContact = createdContacts[0];
  if (mainContact) {
    const resetToken = await createPasswordResetToken(mainContact.id, mainContact.fields.Email ?? "");
    const setPasswordUrl = `${process.env.APP_BASE_URL ?? ""}/login/set-password?token=${encodeURIComponent(resetToken)}`;
    const marketingBaseUrl = process.env.MARKETING_SITE_BASE_URL;

    const commercial = commercialId
      ? await getRecord<CommerciauxFields>(TABLE_IDS.commerciaux, commercialId)
      : undefined;

    await notifyPartnerOnboardingEmail({
      email: mainContact.fields.Email ?? "",
      contactName: mainContact.fields.Prénom ?? "",
      partnerName: nom,
      partnerType: type,
      pageUrl: marketingBaseUrl ? `${marketingBaseUrl}/partenaires/${strapiData.slug}/` : undefined,
      setPasswordUrl,
      commercial: commercial
        ? {
            name: [commercial.fields.Prénom, commercial.fields.Nom].filter(Boolean).join(" "),
            phone: commercial.fields.Téléphone ?? "",
            rdvUrl: commercial.fields["Lien RDV"] ?? "",
          }
        : undefined,
    });
  }

  await logUsage({
    action: "Créer partenaire",
    feature: "Partenaire",
    actor: session,
    detail: contacts.length > 0 ? `${nom} (${contacts.length} contact${contacts.length > 1 ? "s" : ""})` : nom,
  });
  revalidatePath("/clients");
}
