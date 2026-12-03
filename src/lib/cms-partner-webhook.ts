import "server-only";

// Contenu facultatif d'une section de la page CMS — si un objet entier est
// vide, Strapi reprend ses textes par défaut (voir email du contact CMS).
export interface CmsPartnerData {
  name: string;
  slug: string;
  seo?: { title?: string; description?: string };
  hero?: { title?: string; text?: string; cta?: string; mobileCta?: string; imageAlt?: string };
  support?: { title?: string; text?: string; imageAlt?: string };
  steps?: { title?: string; cta?: string; items?: { label?: string; text?: string }[] };
  faq?: { title?: string; items?: { title?: string; text?: string }[] };
  contact?: { title?: string; text?: string };
  finalCta?: { title?: string; cta?: string; mobileCta?: string };
}

// Notifie le scénario Make "CMS - Créer page partenaire (VG)" (webhook custom
// -> cms.evecarplug.com) pour créer la page vitrine d'un nouveau partenaire.
// Fire-and-forget, ne doit jamais faire échouer la création du partenaire
// elle-même (même logique que les autres webhooks Make de l'app).
export async function notifyCreatePartnerPage(params: {
  partenaireRecordId: string;
  logoUrl: string;
  logoFileName: string;
  strapiData: CmsPartnerData;
}): Promise<void> {
  const webhookUrl = process.env.MAKE_NEW_PARTNER_WEBHOOK_URL;
  if (!webhookUrl) {
    console.log(
      `[cms-partner] MAKE_NEW_PARTNER_WEBHOOK_URL non configurée — page CMS non créée pour ${params.partenaireRecordId} (${params.strapiData.slug})`,
    );
    return;
  }

  // Le logo (obligatoire côté CMS) n'est connu qu'après son upload par le
  // scénario Make — "name"/"slug" etc. sont donc scindés en deux moitiés de
  // texte brut (avant/après l'ouverture de l'objet "data") pour que Make
  // n'ait qu'à les coller autour de l'id du logo par simple concaténation de
  // texte, sans reconstruire ni manipuler le JSON lui-même (plus fragile).
  const dataJson = JSON.stringify({ data: params.strapiData });
  const openTag = '{"data":{';
  const splitIndex = dataJson.indexOf(openTag) + openTag.length;

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partenaireRecordId: params.partenaireRecordId,
        logoUrl: params.logoUrl,
        logoFileName: params.logoFileName,
        strapiDataPrefix: dataJson.slice(0, splitIndex),
        strapiDataSuffix: dataJson.slice(splitIndex),
      }),
    });
  } catch (error) {
    console.error("notifyCreatePartnerPage a échoué (action non bloquée) :", error);
  }
}
