import Link from "next/link";
import type { Client } from "@/lib/airtable/mappers";

export interface PipelineGroup {
  pipelineName: string;
  clients: Client[];
}

// Cycle à travers les tokens de couleur sémantiques déjà utilisés ailleurs
// dans l'app (tags de statut) plutôt que d'inventer une nouvelle palette —
// chaque pipeline garde une couleur stable (même ordre à chaque rendu, voir
// page.tsx) sans jamais sortir de la charte.
const ACCENTS = [
  { fg: "var(--color-accent-dark)", bg: "var(--color-accent-light)" },
  { fg: "var(--color-success)", bg: "var(--color-success-bg)" },
  { fg: "var(--color-warning)", bg: "var(--color-warning-bg)" },
  { fg: "var(--color-danger)", bg: "var(--color-danger-bg)" },
  { fg: "var(--color-neutral-text)", bg: "var(--color-neutral-bg)" },
];

// Vue "colonnes" (type kanban) des sociétés à contrat cadre, groupées par
// pipeline Airtable — plus lisible qu'une colonne "Pipeline" noyée dans un
// tableau plat dès qu'il y a plusieurs pipelines distincts.
export function ClientsByPipeline({ groups }: { groups: PipelineGroup[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {groups.map((group, i) => {
        const accent = ACCENTS[i % ACCENTS.length];
        return (
          <div
            key={group.pipelineName}
            className="card overflow-hidden p-0 transition-transform hover:-translate-y-0.5 hover:shadow-md"
          >
            <div style={{ height: 4, background: accent.fg }} />
            <div
              className="flex items-center justify-between gap-2 px-4 py-3"
              style={{ background: accent.bg }}
            >
              <h4 style={{ fontSize: 14, color: accent.fg }}>{group.pipelineName}</h4>
              <span className="tag" style={{ background: "var(--color-surface)", color: accent.fg }}>
                {group.clients.length}
              </span>
            </div>
            <div className="divide-y divide-[var(--color-divider)]">
              {group.clients.map((client) => (
                <Link
                  key={client.id}
                  href={`/clients/${client.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm text-inherit no-underline transition-colors hover:bg-[var(--color-bg)]"
                >
                  <span className="truncate font-medium">{client.name}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="tag tag-neutral" title="Total des demandes">
                      {client.totalRequestsCount ?? 0}
                    </span>
                    <span className="tag tag-success" title="Demandes installées">
                      {client.installedCount ?? 0}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
