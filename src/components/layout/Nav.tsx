"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logoutAction } from "@/app/login/logout-action";
import { setViewAsPartnerAction } from "@/lib/view-as-actions";

type Role = "interne" | "partenaire_location" | "apporteur_affaire" | "partenaire_facturation";

// roles absent = visible pour tout le monde (ex. Tableau de bord, Suivi des
// demandes). roles present = liste blanche explicite des personas autorisées.
type NavLink = { href: string; label: string; hint?: string; roles?: Role[] };

const NAV_GROUPS: { label?: string; links: NavLink[] }[] = [
  {
    links: [{ href: "/", label: "Tableau de bord" }],
  },
  {
    label: "Locations",
    links: [
      { href: "/locations", label: "Locations", roles: ["interne", "partenaire_location"] },
      { href: "/mouvements-locatifs", label: "Mouvements locatifs", roles: ["interne", "partenaire_location"] },
    ],
  },
  {
    // Societes a contrat cadre (pipeline Facturation entreprise) : pas de
    // location de bornes, donc pas de groupe "Locations" — seulement le
    // suivi des demandes installees, voir plus bas.
    label: "Acquisition",
    links: [
      { href: "/bornes-installees", label: "Bornes installées", roles: ["interne", "partenaire_facturation"] },
    ],
  },
  {
    label: "Suivi & gestion",
    links: [
      { href: "/suivi-demandes", label: "Suivi des demandes" },
      { href: "/facturation", label: "Facturation", roles: ["interne"] },
      { href: "/historique", label: "Historique", roles: ["interne"] },
      { href: "/facturation", label: "Historique", roles: ["partenaire_location", "partenaire_facturation"] },
    ],
  },
  {
    label: "Partie interne",
    links: [
      { href: "/clients", label: "Clients", roles: ["interne"] },
      { href: "/indicateurs", label: "KPI utilisation", roles: ["interne"] },
    ],
  },
];

// Libellé lisible du rôle courant — affiché en pied de sidebar (voir
// nav-user-role), dans l'esprit du "Admin EVE" du nouveau design.
const ROLE_LABELS: Record<Role, string> = {
  interne: "Admin EVE",
  partenaire_location: "Partenaire location",
  apporteur_affaire: "Apporteur d'affaires",
  partenaire_facturation: "Société contrat cadre",
};

export function Nav({
  role,
  userName,
  userEmail,
  isPartner = false,
  isApporteur = false,
  isFacturationEntreprise = false,
  viewAsEmail,
  partnerContacts = [],
}: {
  role?: Role;
  userName?: string;
  userEmail?: string;
  // Vrai a la fois pour une vraie session partenaire/apporteur/facturation
  // entreprise et pour un interne en train de "voir comme" l'un des trois —
  // controle ce qui est masque dans la sidebar (role seul ne suffit pas : il
  // reste "interne" pendant la simulation, voir (app)/layout.tsx).
  isPartner?: boolean;
  isApporteur?: boolean;
  isFacturationEntreprise?: boolean;
  viewAsEmail?: string;
  partnerContacts?: { id: string; value: string; label: string }[];
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [viewAsPending, setViewAsPending] = useState(false);

  // Ferme le tiroir mobile à chaque navigation — sinon il reste ouvert
  // par-dessus la nouvelle page. Ajustement pendant le rendu plutôt qu'un
  // useEffect (pattern recommandé par React pour dériver un state depuis
  // une prop qui change).
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setOpen(false);
  }

  // isPartner/isApporteur/isFacturationEntreprise priment sur role tant qu'un
  // interne "voit comme" l'un des trois (role reste "interne" pendant la
  // simulation, voir (app)/layout.tsx).
  const effectiveRole: Role | undefined = isPartner
    ? "partenaire_location"
    : isApporteur
      ? "apporteur_affaire"
      : isFacturationEntreprise
        ? "partenaire_facturation"
        : role;
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    links: group.links.filter((link) => !link.roles || (effectiveRole && link.roles.includes(effectiveRole))),
  })).filter((group) => group.links.length > 0);

  return (
    <>
      <button type="button" className="nav-mobile-toggle" onClick={() => setOpen(true)} aria-label="Ouvrir le menu">
        ☰
      </button>
      {open && (
        <div className="nav-backdrop-visible" onClick={() => setOpen(false)} aria-hidden="true" />
      )}
      <aside className={`flex flex-col nav-sidebar ${open ? "nav-sidebar-open" : ""}`}>
        <button type="button" className="nav-mobile-close" onClick={() => setOpen(false)} aria-label="Fermer le menu">
          ×
        </button>
        <div style={{ padding: "24px 20px" }}>
          <Link href="/" prefetch={false}>
            <Image src="/evecarplug-logo.svg" alt="EVE CAR PLUG" width={110} height={31} priority />
          </Link>
        </div>

        {role === "interne" && partnerContacts.length > 0 && (
          <div style={{ padding: "0 20px 16px" }}>
            <label htmlFor="viewAs" className="nav-section-label" style={{ display: "block", marginBottom: 6 }}>
              Voir comme partenaire
            </label>
            <div className="nav-viewas-box">
              <select
                key={viewAsEmail ?? "none"}
                id="viewAs"
                name="viewAs"
                defaultValue={viewAsEmail ?? ""}
                disabled={viewAsPending}
                onChange={(e) => {
                  const email = e.target.value;
                  setViewAsPending(true);
                  // Rechargement complet plutot qu'une navigation client : le
                  // changement de persona doit se refleter partout (tableau de
                  // bord, sidebar...), pas seulement sur la page courante — le
                  // cache de routage cote client peut sinon garder une page
                  // deja visitee affichee avec les anciennes donnees.
                  const formData = new FormData();
                  formData.set("viewAs", email);
                  void setViewAsPartnerAction(formData).then(() => window.location.reload());
                }}
                className="nav-viewas-select"
              >
                <option value="">— Vue interne —</option>
                {partnerContacts.map((c) => (
                  <option key={c.id} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <nav className="flex flex-col" style={{ padding: "0 12px", flex: 1, gap: 20 }}>
          {groups.map((group) => (
            <div key={group.label ?? group.links[0].href} className="flex flex-col gap-1">
              {group.label && <span className="nav-section-label">{group.label}</span>}
              {group.links.map((link) => {
                const isActive = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
                return (
                  <div key={link.href}>
                    <Link
                      href={link.href}
                      prefetch={false}
                      className="nav-sidebar-link"
                      aria-current={isActive ? "page" : undefined}
                    >
                      {link.label}
                    </Link>
                    {link.hint && <span className="nav-sidebar-hint">{link.hint}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="nav-user-footer">
          {userEmail && (
            <div style={{ marginBottom: 12 }}>
              <div className="nav-user-email">{userName || userEmail}</div>
              <div className="nav-user-role">{role ? ROLE_LABELS[role] : null}</div>
            </div>
          )}
          <form action={logoutAction}>
            <button type="submit" className="btn btn-secondary btn-logout" style={{ width: "100%" }}>
              Se déconnecter
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
