-- Demo rows for Tejo & Norte. Safe to run more than once.

INSERT INTO companies (id, name, short_name, nipc, address, alvara_number, cae, email, phone)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'Tejo & Norte Construções, S.A.',
  'Tejo & Norte',
  '514882331',
  'Rua da Prata, 118, 1100-415 Lisboa',
  '84721',
  '41200 — Construção de edifícios',
  'geral@tejonorte.pt',
  '+351 213 420 180'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO subscriptions (id, company_id, plan_code, status, started_at)
VALUES (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  '11111111-1111-4111-8111-111111111111',
  'full',
  'active',
  '2026-01-01'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO users (id, company_id, email, name, role, job_title, last_seen_label, persona) VALUES
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111111', 'ines.carvalho@tejonorte.pt', 'Inês Carvalho', 'admin', 'Administradora', 'hoje, 09:40', true),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111111', 'miguel.sousa@tejonorte.pt', 'Miguel Sousa', 'gestor', 'Diretor de produção', 'hoje, 08:15', true),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111111', 'helena.duarte@tejonorte.pt', 'Helena Duarte', 'gestor', 'Diretora jurídica', 'ontem, 17:05', false),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111111', 'rita.almeida@tejonorte.pt', 'Rita Almeida', 'colaborador', 'Técnica de orçamentação', 'hoje, 11:20', true),
  ('22222222-2222-4222-8222-222222222205', '11111111-1111-4111-8111-111111111111', 'joao.pires@tejonorte.pt', 'João Pires', 'colaborador', 'Orçamentista', '28 de novembro', false),
  ('22222222-2222-4222-8222-222222222206', '11111111-1111-4111-8111-111111111111', 'tiago.ramos@tejonorte.pt', 'Tiago Ramos', 'colaborador', 'Encarregado geral', '25 de novembro', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO company_qualifications (company_id, subcategory_id, classe) VALUES
  ('11111111-1111-4111-8111-111111111111', '1.1', 6),
  ('11111111-1111-4111-8111-111111111111', '1.4', 5),
  ('11111111-1111-4111-8111-111111111111', '2.1', 5),
  ('11111111-1111-4111-8111-111111111111', '4.12', 3),
  ('11111111-1111-4111-8111-111111111111', '5.11', 4)
ON CONFLICT DO NOTHING;

INSERT INTO vault_documents (
  id, company_id, name, issuer, reference, doc_group, issued_at, expires_at, indefinite, note
) VALUES
(
  '66666666-6666-4666-8666-666666666601',
  '11111111-1111-4111-8111-111111111111',
  'Alvará de empreiteiro de obras públicas',
  'IMPIC, I.P.', 'Alvará n.º 84721', 'alvara', '2016-04-12', NULL, true,
  'Válido por tempo indeterminado.'
),
(
  '66666666-6666-4666-8666-666666666602',
  '11111111-1111-4111-8111-111111111111',
  'Seguro de acidentes de trabalho',
  'Fidelidade', 'Apólice AT-22918', 'seguros', '2025-12-18', '2026-12-18', false,
  NULL
),
(
  '66666666-6666-4666-8666-666666666604',
  '11111111-1111-4111-8111-111111111111',
  'Certidão de não dívida à Autoridade Tributária',
  'Autoridade Tributária e Aduaneira', 'Certidão AT 2026/44192', 'fiscal',
  '2026-09-04', '2026-12-04', false, NULL
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO subcontractors (id, company_id, name, nipc, specialty, contact_name, email) VALUES
(
  '77777777-7777-4777-8777-777777777701',
  '11111111-1111-4111-8111-111111111111',
  'ElectroDouro, Lda.', '509441228',
  'Instalações elétricas de baixa tensão', 'Ana Ribeiro', 'ana.ribeiro@electrodouro.pt'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO subcontractor_documents (id, subcontractor_id, name, expires_at, missing) VALUES
  ('77777777-7777-4777-8777-777777777711', '77777777-7777-4777-8777-777777777701', 'Alvará — 4.ª categoria, classe 3', '2027-08-01', false),
  ('77777777-7777-4777-8777-777777777712', '77777777-7777-4777-8777-777777777701', 'Seguro de acidentes de trabalho', NULL, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO alert_rules (id, company_id, name, subcategory_ids, min_class, max_class, districts, min_value, active) VALUES
(
  '88888888-8888-4888-8888-888888888801',
  '11111111-1111-4111-8111-111111111111',
  'Estruturas de betão no Centro',
  ARRAY['1.1'], 4, 7,
  ARRAY['Coimbra', 'Aveiro', 'Leiria', 'Viseu', 'Guarda', 'Castelo Branco'],
  200000, true
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO reminder_prefs (company_id, days_14, days_7, hours_72, hours_24)
VALUES ('11111111-1111-4111-8111-111111111111', true, true, true, true)
ON CONFLICT (company_id) DO NOTHING;
