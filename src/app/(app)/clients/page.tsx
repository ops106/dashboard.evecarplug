import { redirect } from "next/navigation";
import { getAllClients, getAllLocations, getAllPipelines, getCommercialOptions } from "@/lib/airtable/queries";
import { PARTENAIRE_TYPE_APPORTEUR_AFFAIRES, PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE } from "@/lib/airtable/fields";
import { getSessionUser } from "@/lib/session";
import type { Client } from "@/lib/airtable/mappers";
import { ClientsTable } from "@/components/clients/ClientsTable";
import { ClientsByPipeline, type PipelineGroup } from "@/components/clients/ClientsByPipeline";
import { NewPartnerButton } from "@/components/clients/NewPartnerButton";

// Liste toutes les sociétés partenaires — jamais accessible à une session
// "Partenaire location", qui n'a rien à voir des autres sociétés.
export default async function ClientsPage() {
  const session = await getSessionUser();
  if (session?.role !== "interne") redirect("/");

  const [clients, locations, pipelines, commercials] = await Promise.all([
    getAllClients(),
    getAllLocations(),
    getAllPipelines(),
    getCommercialOptions(),
  ]);

  const activeCounts = new Map<string, number>();
  for (const location of locations) {
    if (!location.isActive || !location.clientId) continue;
    activeCounts.set(location.clientId, (activeCounts.get(location.clientId) ?? 0) + 1);
  }

  // Deux populations bien distinctes côté métier (apporteur d'affaires vs
  // société à contrat cadre) : on les sépare plutôt qu'une colonne "Type"
  // dans un tableau unique. "autres" : filet de sécurité si un futur
  // partenaire n'a aucun des deux types renseigné, pour ne jamais le faire
  // disparaître silencieusement de la liste.
  const apporteurs = clients.filter((c) => c.type === PARTENAIRE_TYPE_APPORTEUR_AFFAIRES);
  const societesCadre = clients.filter((c) => c.type === PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE);
  const autres = clients.filter(
    (c) => c.type !== PARTENAIRE_TYPE_APPORTEUR_AFFAIRES && c.type !== PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE,
  );

  // Certains partenaires d'un même Type peuvent être sur des pipelines
  // différents (voir mapPartenaireRecord) — regroupés en colonnes, triées
  // par taille de groupe pour mettre les pipelines les plus actifs en avant.
  // Les partenaires sans Pipeline lié sont exclus (pas de groupe "Pipeline
  // non défini" à afficher).
  function groupByPipeline(list: Client[]): PipelineGroup[] {
    return Array.from(
      list.reduce((map, client) => {
        if (!client.pipelineName) return map;
        const existing = map.get(client.pipelineName) ?? [];
        map.set(client.pipelineName, [...existing, client]);
        return map;
      }, new Map<string, Client[]>()),
    )
      .map(([pipelineName, groupClients]) => ({ pipelineName, clients: groupClients }))
      .sort((a, b) => b.clients.length - a.clients.length || a.pipelineName.localeCompare(b.pipelineName));
  }

  const societesCadrePipelineGroups = groupByPipeline(societesCadre);
  const apporteursPipelineGroups = groupByPipeline(apporteurs);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 style={{ fontSize: 25 }}>Clients</h2>
          <p className="mt-1 text-sm text-muted">{clients.length} clients partenaires.</p>
        </div>
        <NewPartnerButton pipelines={pipelines} commercials={commercials} />
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2">
          <h4>Sociétés à contrat cadre</h4>
          <span className="tag tag-accent">{societesCadre.length}</span>
        </div>
        <ClientsByPipeline groups={societesCadrePipelineGroups} />
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2">
          <h4>Apporteurs d&apos;affaires</h4>
          <span className="tag tag-accent">{apporteurs.length}</span>
        </div>
        <ClientsByPipeline groups={apporteursPipelineGroups} />
      </div>

      {autres.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <h4>Autres</h4>
            <span className="tag tag-accent">{autres.length}</span>
          </div>
          <ClientsTable clients={autres} activeCounts={activeCounts} />
        </div>
      )}
    </div>
  );
}
