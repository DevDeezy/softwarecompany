-- Pórtico milestone 2: local schema.
-- Reference data (plans, IMPIC categories, districts) lives here.
-- Demo company data lives in db/seed.sql.

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Reference
-- ---------------------------------------------------------------------------

CREATE TABLE plans (
  code text PRIMARY KEY CHECK (code IN ('core', 'plus', 'full', 'enterprise')),
  name text NOT NULL,
  price_eur numeric(10, 2) NOT NULL,
  seats integer,
  summary text NOT NULL
);

CREATE TABLE alvara_categories (
  id text PRIMARY KEY,
  ordinal text NOT NULL,
  name text NOT NULL
);

CREATE TABLE alvara_subcategories (
  id text PRIMARY KEY,
  category_id text NOT NULL REFERENCES alvara_categories (id),
  ordinal text NOT NULL,
  name text NOT NULL
);

CREATE TABLE alvara_classes (
  classe smallint PRIMARY KEY CHECK (classe BETWEEN 1 AND 9),
  max_value numeric(16, 2)
);

CREATE TABLE districts (
  name text PRIMARY KEY
);

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------

CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  short_name text NOT NULL,
  nipc text NOT NULL UNIQUE,
  address text,
  alvara_number text,
  cae text,
  email text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  plan_code text NOT NULL REFERENCES plans (code),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trialing', 'past_due', 'canceled')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX subscriptions_one_active_idx
  ON subscriptions (company_id)
  WHERE status = 'active';

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  email citext NOT NULL UNIQUE,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'gestor', 'colaborador')),
  job_title text,
  last_seen_label text,
  persona boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX users_company_idx ON users (company_id);

CREATE TABLE company_qualifications (
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  subcategory_id text NOT NULL REFERENCES alvara_subcategories (id),
  classe smallint NOT NULL CHECK (classe BETWEEN 1 AND 9),
  PRIMARY KEY (company_id, subcategory_id)
);

-- ---------------------------------------------------------------------------
-- Tenders (anúncios) and raw BASE snapshots
-- ---------------------------------------------------------------------------

CREATE TABLE tenders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  external_id text NOT NULL,
  slug text UNIQUE,
  title text NOT NULL,
  object text,
  ai_summary text,
  contracting_authority_name text,
  contracting_authority_nif text,
  authority_kind text,
  procedure_type text,
  procedure_label text,
  act_type text,
  contract_types text[] NOT NULL DEFAULT '{}',
  cpv_codes text[] NOT NULL DEFAULT '{}',
  cpv_labels text[] NOT NULL DEFAULT '{}',
  district text,
  municipality text,
  estimated_value numeric(16, 2),
  price_label text,
  publication_date date,
  clarifications_until date,
  errors_until date,
  deadline date,
  deadline_time text,
  opening_date date,
  execution_months integer,
  provisional_guarantee text,
  definitive_guarantee text,
  penalties text,
  required_documents text[] NOT NULL DEFAULT '{}',
  obligations text[] NOT NULL DEFAULT '{}',
  lots jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_url text,
  pieces_url text,
  announcement_number text,
  procedure_code text,
  construction_relevant boolean NOT NULL DEFAULT false,
  content_hash text,
  extra jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenders_source_external_uidx UNIQUE (source, external_id)
);

CREATE INDEX tenders_deadline_idx ON tenders (deadline);
CREATE INDEX tenders_publication_idx ON tenders (publication_date DESC);
CREATE INDEX tenders_district_idx ON tenders (district);
CREATE INDEX tenders_authority_nif_idx ON tenders (contracting_authority_nif);
CREATE INDEX tenders_construction_idx ON tenders (construction_relevant, deadline);
CREATE INDEX tenders_cpv_gin ON tenders USING gin (cpv_codes);
CREATE INDEX tenders_contract_types_gin ON tenders USING gin (contract_types);
CREATE INDEX tenders_title_trgm ON tenders USING gin (title gin_trgm_ops);
CREATE INDEX tenders_object_trgm ON tenders USING gin (object gin_trgm_ops);

CREATE TABLE tender_alvara_requirements (
  tender_id uuid NOT NULL REFERENCES tenders (id) ON DELETE CASCADE,
  subcategory_id text NOT NULL REFERENCES alvara_subcategories (id),
  classe smallint CHECK (classe IS NULL OR classe BETWEEN 1 AND 9),
  inferred boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tender_id, subcategory_id)
);

CREATE TABLE base_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  external_id text NOT NULL,
  content_hash text NOT NULL,
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  run_id uuid,
  CONSTRAINT base_snapshots_hash_uidx UNIQUE (source, external_id, content_hash)
);

CREATE INDEX base_snapshots_latest_idx
  ON base_snapshots (source, external_id, fetched_at DESC);
CREATE INDEX base_snapshots_payload_gin
  ON base_snapshots USING gin (payload jsonb_path_ops);

-- Awarded contracts. Schema only in this milestone; ingestion does not fill it.
CREATE TABLE contratos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tender_id uuid REFERENCES tenders (id) ON DELETE SET NULL,
  source text NOT NULL,
  external_id text NOT NULL,
  contracting_authority_nif text,
  contractor_name text,
  contractor_nif text,
  awarded_value numeric(16, 2),
  awarded_on date,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contratos_source_external_uidx UNIQUE (source, external_id)
);

CREATE INDEX contratos_tender_idx ON contratos (tender_id);

-- ---------------------------------------------------------------------------
-- Proposals
-- ---------------------------------------------------------------------------

CREATE TABLE proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  tender_id uuid NOT NULL REFERENCES tenders (id) ON DELETE RESTRICT,
  author_id uuid REFERENCES users (id) ON DELETE SET NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'em-revisao', 'submetida')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX proposals_company_idx ON proposals (company_id, updated_at DESC);
CREATE INDEX proposals_tender_idx ON proposals (tender_id);

CREATE TABLE proposal_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES proposals (id) ON DELETE CASCADE,
  version_number integer NOT NULL CHECK (version_number > 0),
  author_id uuid REFERENCES users (id) ON DELETE SET NULL,
  note text,
  sections jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT proposal_versions_number_uidx UNIQUE (proposal_id, version_number)
);

CREATE INDEX proposal_versions_sections_gin
  ON proposal_versions USING gin (sections jsonb_path_ops);

-- ---------------------------------------------------------------------------
-- Cofre
-- ---------------------------------------------------------------------------

CREATE TABLE vault_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name text NOT NULL,
  issuer text,
  reference text,
  doc_group text NOT NULL CHECK (doc_group IN ('alvara', 'seguros', 'fiscal', 'qualidade', 'seguranca', 'outro')),
  issued_at date,
  expires_at date,
  indefinite boolean NOT NULL DEFAULT false,
  note text,
  file_ref text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX vault_documents_company_idx ON vault_documents (company_id, expires_at);

CREATE TABLE proposal_documents (
  proposal_id uuid NOT NULL REFERENCES proposals (id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES vault_documents (id) ON DELETE CASCADE,
  PRIMARY KEY (proposal_id, document_id)
);

CREATE TABLE subcontractors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name text NOT NULL,
  nipc text,
  specialty text,
  contact_name text,
  email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subcontractor_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subcontractor_id uuid NOT NULL REFERENCES subcontractors (id) ON DELETE CASCADE,
  name text NOT NULL,
  expires_at date,
  missing boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Alerts
-- ---------------------------------------------------------------------------

CREATE TABLE alert_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  name text NOT NULL,
  subcategory_ids text[] NOT NULL DEFAULT '{}',
  min_class smallint NOT NULL DEFAULT 1 CHECK (min_class BETWEEN 1 AND 9),
  max_class smallint NOT NULL DEFAULT 9 CHECK (max_class BETWEEN 1 AND 9),
  districts text[] NOT NULL DEFAULT '{}',
  min_value numeric(16, 2) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (min_class <= max_class)
);

CREATE INDEX alert_rules_company_idx ON alert_rules (company_id);

CREATE TABLE alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  rule_id uuid REFERENCES alert_rules (id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('correspondencia', 'prazo', 'documento')),
  title text NOT NULL,
  body text NOT NULL,
  tender_id uuid REFERENCES tenders (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX alerts_company_idx ON alerts (company_id, created_at DESC);

CREATE TABLE reminder_prefs (
  company_id uuid PRIMARY KEY REFERENCES companies (id) ON DELETE CASCADE,
  days_14 boolean NOT NULL DEFAULT true,
  days_7 boolean NOT NULL DEFAULT true,
  hours_72 boolean NOT NULL DEFAULT true,
  hours_24 boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Sync and jobs
-- ---------------------------------------------------------------------------

CREATE TABLE sync_state (
  source text PRIMARY KEY,
  cursor jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_status text NOT NULL DEFAULT 'idle',
  last_run_at timestamptz,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  error text,
  requested_by uuid REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX jobs_queue_idx ON jobs (status, created_at);

CREATE TABLE job_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES jobs (id) ON DELETE SET NULL,
  job_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed', 'partial')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  fetched integer NOT NULL DEFAULT 0,
  new_count integer NOT NULL DEFAULT 0,
  updated_count integer NOT NULL DEFAULT 0,
  unchanged_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  error text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX job_runs_started_idx ON job_runs (job_name, started_at DESC);

ALTER TABLE base_snapshots
  ADD CONSTRAINT base_snapshots_run_fk
  FOREIGN KEY (run_id) REFERENCES job_runs (id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER companies_updated BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER tenders_updated BEFORE UPDATE ON tenders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER contratos_updated BEFORE UPDATE ON contratos
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER proposals_updated BEFORE UPDATE ON proposals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER vault_documents_updated BEFORE UPDATE ON vault_documents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER alert_rules_updated BEFORE UPDATE ON alert_rules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER sync_state_updated BEFORE UPDATE ON sync_state
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Reference rows
-- ---------------------------------------------------------------------------

INSERT INTO plans (code, name, price_eur, seats, summary) VALUES
  ('core', 'Core', 40, 3, 'Base de concursos, prazos e cofre para consulta.'),
  ('plus', 'Plus', 70, 8, 'Resumos, regras de alerta e gerador de propostas.'),
  ('full', 'Full', 120, 20, 'Cofre completo, com recolha junto de subempreiteiros.'),
  ('enterprise', 'Enterprise', 200, NULL, 'Vários estabelecimentos e acompanhamento dedicado.');

INSERT INTO alvara_classes (classe, max_value) VALUES
  (1, 200000), (2, 400000), (3, 800000), (4, 1600000),
  (5, 3200000), (6, 6400000), (7, 12500000), (8, 19000000), (9, NULL);

INSERT INTO alvara_categories (id, ordinal, name) VALUES
  ('1', '1.ª', 'Edifícios e património construído'),
  ('2', '2.ª', 'Vias de comunicação, obras de urbanização e outras infraestruturas'),
  ('3', '3.ª', 'Obras hidráulicas'),
  ('4', '4.ª', 'Instalações elétricas e mecânicas'),
  ('5', '5.ª', 'Outros trabalhos');

INSERT INTO alvara_subcategories (id, category_id, ordinal, name) VALUES
  ('1.1', '1', '1.ª', 'Estruturas e elementos de betão'),
  ('1.2', '1', '2.ª', 'Estruturas metálicas'),
  ('1.4', '1', '4.ª', 'Alvenarias, rebocos e assentamento de cantarias'),
  ('1.5', '1', '5.ª', 'Estuques, pinturas e outros revestimentos'),
  ('1.6', '1', '6.ª', 'Carpintarias'),
  ('1.10', '1', '10.ª', 'Restauro de bens imóveis histórico-artísticos'),
  ('2.1', '2', '1.ª', 'Vias de circulação rodoviária e aeródromos'),
  ('2.3', '2', '3.ª', 'Pontes e viadutos de betão'),
  ('2.6', '2', '6.ª', 'Saneamento básico'),
  ('2.8', '2', '8.ª', 'Calcetamentos'),
  ('2.9', '2', '9.ª', 'Ajardinamentos'),
  ('2.10', '2', '10.ª', 'Infraestruturas de desporto e lazer'),
  ('3.1', '3', '1.ª', 'Obras fluviais e aproveitamentos hidráulicos'),
  ('3.5', '3', '5.ª', 'Dragagens'),
  ('4.1', '4', '1.ª', 'Instalações elétricas de utilização de baixa tensão'),
  ('4.12', '4', '12.ª', 'Aquecimento, ventilação, ar condicionado e refrigeração'),
  ('5.1', '5', '1.ª', 'Demolições'),
  ('5.2', '5', '2.ª', 'Movimentação de terras'),
  ('5.11', '5', '11.ª', 'Impermeabilizações e isolamentos');

INSERT INTO districts (name) VALUES
  ('Aveiro'), ('Beja'), ('Braga'), ('Bragança'), ('Castelo Branco'),
  ('Coimbra'), ('Évora'), ('Faro'), ('Guarda'), ('Leiria'),
  ('Lisboa'), ('Portalegre'), ('Porto'), ('Santarém'), ('Setúbal'),
  ('Viana do Castelo'), ('Vila Real'), ('Viseu'),
  ('Região Autónoma dos Açores'), ('Região Autónoma da Madeira');

INSERT INTO sync_state (source, last_status) VALUES
  ('dados-gov', 'idle'),
  ('base-v2', 'idle');

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
