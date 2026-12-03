"use client";

import { useEffect, useRef, useState } from "react";
import { closeDialogOnBackdropClick, useDialogAction } from "@/lib/useDialogAction";
import { createPartenaireAction } from "@/lib/airtable/partenaire-actions";
import { PARTENAIRE_TYPE_APPORTEUR_AFFAIRES, PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE } from "@/lib/airtable/fields";
import type { CommercialOption, PipelineOption } from "@/lib/airtable/queries";
import { BoltIcon, CheckIcon, ChevronDownIcon, CoinsIcon, PlusIcon } from "@/components/ui/icons";

function pipelineInitials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

// Remplace un <select> natif, dont le menu déroulant ne peut pas être
// restylé (fond gris imposé par l'OS/le navigateur) — dessine son propre
// panneau d'options pour rester dans la charte de l'app.
function PipelineListbox({
  pipelines,
  value,
  onChange,
}: {
  pipelines: PipelineOption[];
  value: PipelineOption | null;
  onChange: (pipeline: PipelineOption) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onOutsideClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, [open]);

  function openPanel() {
    setActiveIndex(Math.max(0, pipelines.findIndex((p) => p.id === value?.id)));
    setOpen(true);
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openPanel();
    }
  }

  function handlePanelKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(pipelines.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      onChange(pipelines[activeIndex]);
      setOpen(false);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="listbox-wrap" ref={wrapRef}>
      <button
        type="button"
        className="input listbox-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="new-partner-pipeline-label"
        onClick={() => (open ? setOpen(false) : openPanel())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={value ? undefined : "listbox-placeholder"}>{value?.name ?? "Choisir un pipeline"}</span>
        <ChevronDownIcon />
      </button>
      {open && (
        <div className="listbox-panel" role="listbox" tabIndex={-1} onKeyDown={handlePanelKeyDown}>
          {pipelines.map((pipeline, i) => (
            <div
              key={pipeline.id}
              role="option"
              aria-selected={value?.id === pipeline.id}
              className={`listbox-option ${i === activeIndex ? "is-active" : ""}`}
              onMouseEnter={() => setActiveIndex(i)}
              onClick={() => {
                onChange(pipeline);
                setOpen(false);
              }}
            >
              <span className="listbox-option-badge">{pipelineInitials(pipeline.name)}</span>
              <span className="listbox-option-label">{pipeline.name}</span>
              {value?.id === pipeline.id && <CheckIcon />}
            </div>
          ))}
          <p className="listbox-hint">↑ ↓ pour naviguer · Entrée pour choisir</p>
        </div>
      )}
    </div>
  );
}

// Champ texte/textarea générique pour les sections de contenu CMS —
// toujours optionnel, toujours non contrôlé (lu depuis le FormData au
// submit, voir createPartenaireAction).
function TextField({
  name,
  label,
  textarea = false,
  rows = 2,
  placeholder,
}: {
  name: string;
  label: string;
  textarea?: boolean;
  rows?: number;
  placeholder?: string;
}) {
  const id = `new-partner-${name}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {textarea ? (
        <textarea id={id} name={name} className="input" rows={rows} placeholder={placeholder} />
      ) : (
        <input id={id} name={name} className="input" placeholder={placeholder} />
      )}
    </div>
  );
}

// Liste dynamique générique (+ ajouter / retirer), non contrôlée : seul le
// nombre de lignes et leurs clés sont de l'état React, les valeurs sont
// lues depuis le FormData au submit (voir parseContactRows/parseStepRows/
// parseFaqRows côté serveur). `fields` décrit chaque colonne par son `name`
// de champ HTML.
function RowList({
  label,
  addLabel,
  rows,
  fields,
  onAdd,
  onRemove,
  minRows = 0,
}: {
  label: React.ReactNode;
  addLabel: string;
  rows: number[];
  fields: { name: string; placeholder: string; type?: string; required?: boolean }[];
  onAdd: () => void;
  onRemove: (id: number) => void;
  minRows?: number;
}) {
  const rowClass = fields.length >= 3 ? "contact-row" : "pair-row";
  return (
    <div className="field">
      <label>{label}</label>
      {rows.map((id) => (
        <div key={id} className={rowClass}>
          {fields.map((f) => (
            <input
              key={f.name}
              name={f.name}
              type={f.type ?? "text"}
              placeholder={f.placeholder}
              className="input"
              required={f.required}
            />
          ))}
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => onRemove(id)}
            disabled={rows.length <= minRows}
            aria-label="Retirer cette ligne"
          >
            ✕
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-secondary btn-sm" onClick={onAdd}>
        <PlusIcon /> {addLabel}
      </button>
    </div>
  );
}

// Compteur d'id partagé par toutes les listes dynamiques du formulaire —
// un seul `useRef` par liste suffit, pas besoin d'un composant dédié.
// `initialRows` : nombre de lignes présentes par défaut (voir contacts,
// obligatoires — le mail d'onboarding part sur le premier).
function useRowList(initialRows = 0) {
  const nextId = useRef(initialRows);
  const [rows, setRows] = useState<number[]>(() => Array.from({ length: initialRows }, (_, i) => i));
  return {
    rows,
    add: () => setRows((r) => [...r, nextId.current++]),
    remove: (id: number) => setRows((r) => r.filter((x) => x !== id)),
    reset: () => setRows(Array.from({ length: initialRows }, (_, i) => i)),
  };
}

const STEP_LABELS = ["Informations", "Contenu de sa page sur le site"];

export function NewPartnerButton({
  pipelines,
  commercials,
}: {
  pipelines: PipelineOption[];
  commercials: CommercialOption[];
}) {
  const { dialogRef, pending, error, setError, open, close, run } = useDialogAction();
  const [step, setStep] = useState<0 | 1>(0);
  const [selectedPipeline, setSelectedPipeline] = useState<PipelineOption | null>(null);
  const [type, setType] = useState("");
  const [hasEntities, setHasEntities] = useState(false);
  const contacts = useRowList(1);
  const steps = useRowList();
  const faq = useRowList();

  function resetForm() {
    setStep(0);
    setSelectedPipeline(null);
    setType("");
    setHasEntities(false);
    contacts.reset();
    steps.reset();
    faq.reset();
  }

  async function handleSubmit(formData: FormData) {
    if (!selectedPipeline) {
      setError("Choisis un pipeline.");
      setStep(0);
      return;
    }
    formData.set("pipelineId", selectedPipeline.id);
    const ok = await run(() => createPartenaireAction(formData));
    if (ok) resetForm();
  }

  return (
    <>
      <button type="button" className="btn btn-primary" onClick={open}>
        <PlusIcon /> Nouveau partenaire
      </button>
      <dialog
        ref={dialogRef}
        className="dialog dialog-md"
        aria-labelledby="new-partner-title"
        onClick={closeDialogOnBackdropClick}
      >
        <form action={handleSubmit} className="dialog-body">
          <div className="dialog-header">
            <span className="dialog-header-icon">
              <PlusIcon />
            </span>
            <div>
              <h3 id="new-partner-title">Nouveau partenaire</h3>
              <p>Ajoute une nouvelle société à la plateforme.</p>
            </div>
          </div>

          <div className="dialog-steps">
            {STEP_LABELS.map((label, i) => (
              <span key={label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className={`dialog-steps-dot ${i === step ? "is-active" : ""}`} />
                {label}
                {i < STEP_LABELS.length - 1 && <span style={{ margin: "0 2px" }}>·</span>}
              </span>
            ))}
          </div>

          <div style={{ display: step === 0 ? "contents" : "none" }}>
            <div className="field">
              <label htmlFor="new-partner-nom">Nom de l&apos;entreprise</label>
              <input id="new-partner-nom" name="nom" className="input" required />
            </div>

            <div className="field">
              <label htmlFor="new-partner-logo">Logo</label>
              <input
                id="new-partner-logo"
                name="logo"
                type="file"
                accept="image/png,image/jpeg"
                className="input"
                required
              />
              <p className="field-hint">PNG ou JPG — le SVG n&apos;est pas accepté par le site. Sert à créer sa page.</p>
            </div>

            <div className="field">
              <label>Type</label>
              <div className="type-choice-group">
                <label className="type-choice">
                  <input
                    type="radio"
                    name="type"
                    value={PARTENAIRE_TYPE_APPORTEUR_AFFAIRES}
                    checked={type === PARTENAIRE_TYPE_APPORTEUR_AFFAIRES}
                    onChange={(e) => setType(e.target.value)}
                    required
                  />
                  <span className="type-choice-card">
                    <CoinsIcon />
                    Apporteur d&apos;affaires
                  </span>
                </label>
                <label className="type-choice">
                  <input
                    type="radio"
                    name="type"
                    value={PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE}
                    checked={type === PARTENAIRE_TYPE_SOCIETE_CONTRAT_CADRE}
                    onChange={(e) => setType(e.target.value)}
                  />
                  <span className="type-choice-card">
                    <BoltIcon />
                    Société contrat cadre
                  </span>
                </label>
              </div>
            </div>

            <div className="field">
              <label id="new-partner-pipeline-label">Pipeline</label>
              <PipelineListbox pipelines={pipelines} value={selectedPipeline} onChange={setSelectedPipeline} />
              <p className="field-hint">Détermine dans quelle colonne il apparaît sur cette page.</p>
            </div>

            <div className="field">
              <label htmlFor="new-partner-commercial">
                Commercial responsable de l&apos;onboarding <span className="field-optional">(optionnel)</span>
              </label>
              <select id="new-partner-commercial" name="commercialId" className="input" defaultValue="">
                <option value="">— Aucun —</option>
                {commercials.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <p className="field-hint">Son lien de rendez-vous et ses coordonnées sont ajoutés au mail d&apos;accès du partenaire.</p>
            </div>

            <div className="field">
              <label>Options avancées</label>
              <div className="field-group">
                {type === PARTENAIRE_TYPE_APPORTEUR_AFFAIRES && (
                  <>
                    <label className="checkbox-row">
                      <input type="checkbox" name="ajoutCommercial" />
                      <span className="checkbox-box">
                        <CheckIcon />
                      </span>
                      <span>Le client veut suivre les demandes par commercial</span>
                    </label>
                    <label className="checkbox-row">
                      <input type="checkbox" name="ajoutProduit" />
                      <span className="checkbox-box">
                        <CheckIcon />
                      </span>
                      <span>Le client veut suivre les demandes par produit (véhicule)</span>
                    </label>
                  </>
                )}
                <label className="checkbox-row">
                  <input type="checkbox" checked={hasEntities} onChange={(e) => setHasEntities(e.target.checked)} />
                  <span className="checkbox-box">
                    <CheckIcon />
                  </span>
                  <span>Ce partenaire a plusieurs entités (marques/filiales)</span>
                </label>
                {hasEntities && (
                  <div style={{ marginTop: 8 }}>
                    <textarea
                      name="entites"
                      className="input"
                      rows={3}
                      placeholder={"Une entité par ligne, ex. :\nAudika\nAudika Groupe"}
                    />
                    <p className="field-hint">Une entité par ligne.</p>
                  </div>
                )}
              </div>
            </div>

            <RowList
              label="Contacts"
              addLabel="Ajouter un contact"
              rows={contacts.rows}
              onAdd={contacts.add}
              onRemove={contacts.remove}
              minRows={1}
              fields={[
                { name: "contactPrenom", placeholder: "Prénom", required: true },
                { name: "contactNom", placeholder: "Nom" },
                { name: "contactEmail", placeholder: "Email", type: "email", required: true },
              ]}
            />
            <p className="field-hint" style={{ marginTop: -8 }}>
              Le premier contact reçoit le mail d&apos;accès à sa plateforme et à sa page.
            </p>
          </div>

          <div style={{ display: step === 1 ? "contents" : "none" }}>
            <p className="field-hint" style={{ margin: "-4px 0 0" }}>
              Tout est optionnel : une section laissée vide garde les textes et images par défaut du site.
            </p>

            <div className="field-group">
              <p className="field-group-title">Référencement (SEO)</p>
              <TextField name="seoTitle" label="Titre" />
              <TextField name="seoDescription" label="Description" textarea />
            </div>

            <div className="field-group">
              <p className="field-group-title">En-tête de page (hero)</p>
              <TextField name="heroTitle" label="Titre" />
              <TextField name="heroText" label="Texte" textarea />
              <TextField name="heroCta" label="Bouton" />
              <TextField name="heroMobileCta" label="Bouton (mobile)" />
              <TextField name="heroImageAlt" label="Texte alternatif de l'image" />
            </div>

            <div className="field-group">
              <p className="field-group-title">Accompagnement</p>
              <TextField name="supportTitle" label="Titre" />
              <TextField name="supportText" label="Texte" textarea />
              <TextField name="supportImageAlt" label="Texte alternatif de l'image" />
            </div>

            <div className="field-group">
              <p className="field-group-title">Étapes</p>
              <TextField name="stepsTitle" label="Titre" />
              <TextField name="stepsCta" label="Bouton" />
              <RowList
                label="Liste des étapes"
                addLabel="Ajouter une étape"
                rows={steps.rows}
                onAdd={steps.add}
                onRemove={steps.remove}
                fields={[
                  { name: "stepLabel", placeholder: "Label, ex. Demande" },
                  { name: "stepText", placeholder: "Texte, ex. Décrivez votre projet" },
                ]}
              />
            </div>

            <div className="field-group">
              <p className="field-group-title">FAQ</p>
              <TextField name="faqTitle" label="Titre" />
              <RowList
                label="Questions"
                addLabel="Ajouter une question"
                rows={faq.rows}
                onAdd={faq.add}
                onRemove={faq.remove}
                fields={[
                  { name: "faqQuestion", placeholder: "Question" },
                  { name: "faqAnswer", placeholder: "Réponse" },
                ]}
              />
            </div>

            <div className="field-group">
              <p className="field-group-title">Contact</p>
              <TextField name="contactTitle" label="Titre" />
              <TextField name="contactText" label="Texte" textarea />
            </div>

            <div className="field-group">
              <p className="field-group-title">Appel à l&apos;action final</p>
              <TextField name="finalCtaTitle" label="Titre" />
              <TextField name="finalCtaCta" label="Bouton" />
              <TextField name="finalCtaMobileCta" label="Bouton (mobile)" />
            </div>
          </div>

          {error && <p className="field-error">{error}</p>}
          <div className="dialog-footer">
            {step === 0 ? (
              <>
                <button type="button" className="btn btn-ghost" onClick={close}>
                  Annuler
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setStep(1)}>
                  Suivant
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-ghost" onClick={() => setStep(0)}>
                  ← Retour
                </button>
                <button type="submit" className="btn btn-primary" disabled={pending}>
                  {pending ? "Création..." : "Créer"}
                </button>
              </>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
