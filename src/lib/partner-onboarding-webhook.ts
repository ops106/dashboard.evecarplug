import "server-only";
import { PARTENAIRE_TYPE_APPORTEUR_AFFAIRES } from "./airtable/fields";

// Design repris tel quel de la maquette validee (voir artifact "Mails
// d'acces partenaires") : memes couleurs, memes cartes. Le logo etait a
// l'origine encode en base64 dans le <img> (pour eviter de dependre d'une
// URL publique), mais Brevo/Gmail l'affichaient casse (icone brisee) — le
// PNG est maintenant servi depuis /public et reference par URL.
// Idem pour l'icone "play" des boutons : le glyphe Unicode avec selecteur de
// presentation texte s'affichait en emoji orange sur certains clients (le
// selecteur est souvent supprime par l'assainissement HTML des webmails) —
// remplace par un triangle CSS (bordures), fiable partout.
const INK = "#1A3C3D";
const MINT = "#63EC9A";
const BODY = "#232323";
const MUTED = "#5a6e6f";
const DARK_LINE = "#2e5455";
const LIGHT_TEXT = "#e3eeee";

function logoUrl(): string {
  return `${process.env.APP_BASE_URL ?? ""}/eve-logo-email.png`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Triangle "play" en CSS pur (bordures) — pas de glyphe Unicode ni d'image,
// donc pas de risque de rendu en emoji colore ou d'icone cassee.
function playIcon(color: string): string {
  return `<div style="width:0;height:0;border-top:6px solid transparent;border-bottom:6px solid transparent;border-left:9px solid ${color};margin:0 auto;"></div>`;
}

// Bouton "pilule + icône play" exactement comme sur la maquette : deux
// cellules de même couleur (celle du texte, puis une étroite avec le triangle).
function button(label: string, url: string, bg: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${bg};border-radius:5px"><a href="${url}" style="display:inline-block;padding:12px 18px;font-size:16px;font-weight:500;color:${INK};text-decoration:none">${escapeHtml(label)}</a></td><td width="4" style="font-size:0">&nbsp;</td><td width="44" align="center" style="background:${bg};border-radius:5px"><a href="${url}" style="display:block;padding:15px 0;text-decoration:none">${playIcon(INK)}</a></td></tr></table>`;
}

function grayCard(eyebrow: string, title: string, body: string): string {
  return `<tr><td style="padding:12px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F2F2;border-radius:16px"><tr><td style="padding:22px 24px"><p style="margin:0 0 6px;font-size:13px;font-weight:600;color:${MUTED}">${eyebrow}</p><h2 style="margin:0 0 8px;font-size:21px;line-height:1.2;font-weight:600;color:${INK}">${title}</h2>${body}</td></tr></table></td></tr>`;
}

const STEPS_ROWS: [string, string][] = [
  ["48 h", "Un premier contact par un conseiller EVE."],
  ["SMS", "Un lien pour envoyer les photos de l'installation."],
  ["48 h", "Un devis, une fois les photos reçues."],
  ["Pose", "Par l'un de nos électriciens partenaires, sélectionnés sur des critères exigeants."],
];

function stepsCard(title: string): string {
  const rows = STEPS_ROWS.map(
    ([tag, text], i) =>
      `<tr><td width="76" style="padding:9px 0;font-weight:700;color:${MINT};white-space:nowrap;vertical-align:top;${i > 0 ? `border-top:1px solid ${DARK_LINE};` : ""}">${tag}</td><td style="padding:9px 0;${i > 0 ? `border-top:1px solid ${DARK_LINE};` : ""}">${text}</td></tr>`,
  ).join("");
  return `<tr><td style="padding:12px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${INK};border-radius:16px"><tr><td style="padding:22px 24px"><h2 style="margin:0 0 8px;font-size:21px;line-height:1.2;font-weight:600;color:#ffffff">${title}</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:15px;line-height:1.5;color:${LIGHT_TEXT}">${rows}</table></td></tr></table></td></tr>`;
}

function kickoffCard(title: string, body: string, rdvUrl: string): string {
  return `<tr><td style="padding:12px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${MINT};border-radius:16px"><tr><td style="padding:22px 24px"><p style="margin:0;font-size:40px;line-height:1;font-weight:600;color:${INK}">20 min</p><h2 style="margin:10px 0 8px;font-size:21px;line-height:1.2;font-weight:600;color:${INK}">${title}</h2><p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:${INK}">${body}</p>${button("Choisir un créneau", rdvUrl, "#ffffff")}</td></tr></table></td></tr>`;
}

export interface PartnerOnboardingParams {
  email: string;
  contactName: string;
  partnerName: string;
  partnerType: string;
  pageUrl?: string;
  setPasswordUrl: string;
  commercial?: { name: string; phone: string; rdvUrl: string };
}

function buildHtml(params: PartnerOnboardingParams): { subject: string; html: string } {
  const isApporteur = params.partnerType === PARTENAIRE_TYPE_APPORTEUR_AFFAIRES;
  const entreprise = escapeHtml(params.partnerName);
  const prenom = escapeHtml(params.contactName);

  const title = isApporteur ? "Bienvenue dans le réseau EVE Car Plug." : `L'espace ${entreprise} est prêt.`;
  const intro = isApporteur
    ? "Merci de rejoindre nos partenaires. À partir d'aujourd'hui, chaque client que vous nous recommandez est pris en charge de bout en bout, et vous suivez son dossier en temps réel."
    : "Dès aujourd'hui, vos collaborateurs peuvent demander l'installation d'une borne de recharge à leur domicile. Vous avez accès à deux outils pour piloter ce déploiement.";

  const platformCard = grayCard(
    "Pour vous",
    isApporteur ? "Votre espace de suivi" : "Votre plateforme de suivi",
    `<p style="margin:0 0 0px;font-size:15px;line-height:1.55;color:${BODY}">${
      isApporteur
        ? "Vous y transmettez une demande en quelques clics et vous suivez chaque affaire, du premier contact jusqu'à l'installation de la borne."
        : "Vous y suivez chaque demande de vos collaborateurs, de la prise de contact jusqu'à la mise en service de la borne. C'est aussi là que vous validez les demandes et les devis."
    }</p><div style="margin-top:18px">${button("Créer mon mot de passe", params.setPasswordUrl, MINT)}</div>`,
  );

  const pageCard = params.pageUrl
    ? grayCard(
        isApporteur ? "Pour vos équipes" : "Pour vos collaborateurs",
        isApporteur ? "Votre page partenaire" : "Votre page collaborateurs",
        `<p style="margin:0 0 0px;font-size:15px;line-height:1.55;color:${BODY}">${
          isApporteur
            ? `C'est la page à donner à vos vendeurs. Ils l'envoient à leurs clients, ou la remplissent avec eux pendant le rendez-vous. Chaque demande est automatiquement rattachée à ${entreprise}.`
            : "C'est la page à diffuser en interne. Vos collaborateurs y découvrent l'offre et déposent leur demande en deux minutes. Chaque demande arrive automatiquement dans votre plateforme."
        }</p><div style="margin-top:18px">${button("Voir ma page", params.pageUrl, "#ffffff")}</div>`,
      )
    : "";

  const kickoff = params.commercial?.rdvUrl
    ? kickoffCard(
        isApporteur ? "Présentons l'espace à vous et à vos équipes." : "Prenons en main votre espace ensemble.",
        isApporteur
          ? "En visio, nous transmettons ensemble une demande de démonstration et nous voyons comment vos vendeurs utilisent la page. Vous repartez prêt à nous recommander vos premiers clients."
          : "En visio, nous traitons une demande de démonstration dans votre plateforme et nous préparons la diffusion de votre page. Vous repartez prêt à recevoir vos premières demandes.",
        params.commercial.rdvUrl,
      )
    : "";

  const signature = params.commercial
    ? `<p style="margin:0;font-weight:600;color:${INK}">${escapeHtml(params.commercial.name)}</p><p style="margin:0;color:${MUTED};font-size:14px">EVE Car Plug · ${escapeHtml(params.commercial.phone)}</p>`
    : `<p style="margin:0;font-weight:600;color:${INK}">L'équipe EVE Car Plug</p>`;

  const subject = isApporteur
    ? "Votre espace partenaire EVE Car Plug est prêt"
    : `Votre espace EVE Car Plug est prêt, ${params.contactName}`;

  const footerDisclaimer = isApporteur
    ? `Vous recevez ce mail car ${entreprise} est partenaire d'EVE Car Plug. Une question ? Répondez simplement à ce mail.`
    : `Vous recevez ce mail car ${entreprise} a signé un contrat cadre avec EVE Car Plug. Une question ? Répondez simplement à ce mail.`;

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title><link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet"></head><body style="margin:0;padding:0;background:#F2F2F2"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F2F2F2;border-radius:16px">
<tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;font-family:Figtree,Arial,Helvetica,sans-serif;color:${BODY}">
<tr><td style="padding:28px 32px 0"><img src="${logoUrl()}" alt="EVE Car Plug" width="86" height="24" style="display:block;border:0;width:86px;height:24px"></td></tr>
<tr><td style="padding:22px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="38%" style="border-top:2px solid ${MINT};font-size:0;line-height:0">&nbsp;</td><td style="font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>
<tr><td style="padding:22px 32px 6px">
<h1 style="margin:0 0 18px;font-size:32px;line-height:1.08;font-weight:600;color:${INK}">${title}</h1>
<p style="margin:0 0 12px;font-size:16px;line-height:1.55;color:${BODY}">Bonjour ${prenom},</p>
<p style="margin:0 0 0px;font-size:16px;line-height:1.55;color:${BODY}">${intro}</p>
</td></tr>
${platformCard}
${pageCard}
${stepsCard(isApporteur ? "Ce que nous faisons pour vos clients" : "Ce que nous faisons pour chaque collaborateur")}
${kickoff}
<tr><td style="padding:28px 32px 28px;font-size:16px;line-height:1.55">
<p style="margin:0 0 14px">À très vite,</p>
${signature}
</td></tr>
<tr><td style="padding:16px 32px 22px;font-size:12px;line-height:1.5;color:#7a8b8c;border-top:1px solid #ececec">${footerDisclaimer}</td></tr>
</table></td></tr></table></body></html>`;

  return { subject, html };
}

// Notifie le scenario Make "Onboarding partenaire - Mail d'acces" (webhook
// custom -> Brevo), meme pattern que notifyPasswordResetRequested. Le HTML
// final est construit ici (pas dans Make) pour les memes raisons que le
// webhook CMS : Make gere mal la construction de contenu, juste le transport.
export async function notifyPartnerOnboardingEmail(params: PartnerOnboardingParams): Promise<void> {
  const webhookUrl = process.env.MAKE_PARTNER_ONBOARDING_WEBHOOK_URL;
  const { subject, html } = buildHtml(params);

  if (!webhookUrl) {
    console.log(
      `[partner-onboarding] MAKE_PARTNER_ONBOARDING_WEBHOOK_URL non configurée — mail non envoyé pour ${params.email} (${params.partnerName})`,
    );
    return;
  }

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: params.contactName,
        email: params.email,
        subject,
        htmlContent: html,
      }),
    });
  } catch (error) {
    console.error("notifyPartnerOnboardingEmail a échoué (action non bloquée) :", error);
  }
}
