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

INSERT INTO tenders (
  id, source, external_id, slug, title, object, ai_summary,
  contracting_authority_name, contracting_authority_nif, authority_kind,
  procedure_type, procedure_label, contract_types, cpv_codes, cpv_labels,
  district, municipality, estimated_value, price_label, publication_date,
  clarifications_until, errors_until, deadline, deadline_time, opening_date,
  execution_months, provisional_guarantee, definitive_guarantee, penalties,
  required_documents, obligations, announcement_number, procedure_code,
  construction_relevant, source_url
) VALUES
(
  '33333333-3333-4333-8333-333333333301',
  'mock', 'celas-coimbra', 'celas-coimbra',
  'Requalificação da Escola Básica de Celas',
  'Empreitada de requalificação do edifício escolar e do recreio.',
  'A Câmara de Coimbra quer requalificar a Escola Básica de Celas. Preço base 1 280 000 €. Propostas até 15 de dezembro de 2026.',
  'Município de Coimbra', NULL, 'Município',
  'concurso-publico', 'Concurso público', ARRAY['empreitada'],
  ARRAY['45214200-2'], ARRAY['Trabalhos de construção de edifícios escolares'],
  'Coimbra', 'Coimbra', 1280000, 'Preço base', '2026-11-18',
  '2026-12-05', '2026-12-08', '2026-12-15', '17:00', '2026-12-16',
  14, '2% do preço base, com a proposta', '5% do preço contratual',
  '1 ‰ do preço contratual por cada dia de atraso, até 20%.',
  ARRAY['Plano de segurança e saúde'], ARRAY['Gestão de resíduos de construção e demolição'],
  'Anúncio n.º 21440/2026', 'CP 18/DMPO/2026', true, 'https://www.base.gov.pt'
),
(
  '33333333-3333-4333-8333-333333333302',
  'mock', 'en109-aveiro', 'en109-aveiro',
  'Conservação da EN 109 entre Aveiro e Estarreja',
  'Reabilitação do pavimento, drenagem e sinalização da EN 109.',
  'A Infraestruturas de Portugal reabilita a EN 109. Preço base 4 850 000 €. Classe 6, acima do alvará da empresa.',
  'Infraestruturas de Portugal, S.A.', NULL, 'Empresa pública',
  'concurso-publico', 'Concurso público', ARRAY['empreitada'],
  ARRAY['45233120-6'], ARRAY['Trabalhos de construção de estradas'],
  'Aveiro', 'Aveiro', 4850000, 'Preço base', '2026-11-12',
  '2026-11-30', '2026-12-02', '2026-12-08', '17:00', '2026-12-09',
  18, '5% do preço base', '5% do preço contratual',
  '1 ‰ do preço contratual por dia de atraso, até 20%.',
  ARRAY['Plano de desvios de trânsito'], ARRAY['Trabalhos noturnos nos nós'],
  'Anúncio n.º 19882/2026', 'CP 64/IP/2026', true, 'https://www.base.gov.pt'
),
(
  '33333333-3333-4333-8333-333333333303',
  'mock', 'tuneis-metro', 'tuneis-metro',
  'Impermeabilização de túneis da linha Amarela',
  'Tratamento de infiltrações em troços da linha Amarela, em período noturno.',
  'O Metro de Lisboa estanca infiltrações na linha Amarela. Preço base 1 450 000 €. Prazo 4 de dezembro de 2026.',
  'Metro de Lisboa, E.P.E.', NULL, 'Empresa pública',
  'concurso-publico', 'Concurso público', ARRAY['empreitada'],
  ARRAY['45261420-4'], ARRAY['Trabalhos de impermeabilização'],
  'Lisboa', 'Lisboa', 1450000, 'Preço base', '2026-11-17',
  '2026-11-27', '2026-11-30', '2026-12-04', '17:00', '2026-12-05',
  8, 'Não exigida', '5% do preço contratual',
  '5 000 € por cada abertura tardia da linha, até 15%.',
  ARRAY['Plano de segurança em via'], ARRAY['Trabalhos na janela noturna'],
  'Anúncio n.º 24102/2026', 'CP 31/ML/2026', true, 'https://www.base.gov.pt'
)
ON CONFLICT (source, external_id) DO NOTHING;

INSERT INTO tender_alvara_requirements (tender_id, subcategory_id, classe, inferred) VALUES
  ('33333333-3333-4333-8333-333333333301', '1.1', 4, false),
  ('33333333-3333-4333-8333-333333333302', '2.1', 6, false),
  ('33333333-3333-4333-8333-333333333303', '5.11', 4, false)
ON CONFLICT DO NOTHING;

INSERT INTO proposals (id, company_id, tender_id, author_id, title, status, updated_at) VALUES
(
  '44444444-4444-4444-8444-444444444401',
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333301',
  '22222222-2222-4222-8222-222222222204',
  'Proposta — Escola Básica de Celas',
  'em-revisao',
  '2026-11-27T18:10:00Z'
),
(
  '44444444-4444-4444-8444-444444444402',
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333302',
  '22222222-2222-4222-8222-222222222201',
  'Proposta — EN 109, Aveiro–Estarreja',
  'rascunho',
  '2026-12-01T09:05:00Z'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO proposal_versions (id, proposal_id, version_number, author_id, note, sections, created_at) VALUES
(
  '55555555-5555-4555-8555-555555555501',
  '44444444-4444-4444-8444-444444444401',
  1,
  '22222222-2222-4222-8222-222222222204',
  'Primeiro rascunho a partir do anúncio.',
  '{"identificacao":"Tejo & Norte Construções, S.A.","preco":"Preço proposto: 1 248 000 €, sem IVA. Prazo: 14 meses.","memoria":"Requalificação da escola, seguindo o caderno de encargos.","meios":"Diretor de obra e encarregado geral.","seguranca":"Plano de segurança e saúde nos termos do Decreto-Lei n.º 273/2003.","declaracoes":"Alvará n.º 84721. 1.ª categoria, 1.ª subcategoria, classe 4."}'::jsonb,
  '2026-11-18T15:20:00Z'
),
(
  '55555555-5555-4555-8555-555555555503',
  '44444444-4444-4444-8444-444444444401',
  3,
  '22222222-2222-4222-8222-222222222204',
  'Preço revisto para 1 214 000 € depois da medição.',
  '{"identificacao":"Tejo & Norte Construções, S.A.","preco":"Preço proposto: 1 214 000 €, sem IVA. Prazo: 16 meses.","memoria":"Medição revista: menos caixilharia, a mesma cantaria do recreio.","meios":"Reforço de um segundo encarregado na fase da cobertura.","seguranca":"Plano de segurança e saúde nos termos do Decreto-Lei n.º 273/2003.","declaracoes":"Alvará n.º 84721 cobre a classe 4 exigida."}'::jsonb,
  '2026-11-27T18:10:00Z'
),
(
  '55555555-5555-4555-8555-555555555512',
  '44444444-4444-4444-8444-444444444402',
  2,
  '22222222-2222-4222-8222-222222222201',
  'Consórcio com a ViaLitoral para a classe 6.',
  '{"identificacao":"Tejo & Norte Construções, S.A.","preco":"Preço proposto: 4 540 000 €, sem IVA. Prazo: 18 meses.","memoria":"Consórcio com a ViaLitoral, S.A., classe 7 na 2.ª categoria.","meios":"A ViaLitoral assume a pavimentação betuminosa.","seguranca":"Plano de desvios e trabalhos noturnos.","declaracoes":"A classe 6 exigida excede a classe 5 do alvará. Consórcio identificado."}'::jsonb,
  '2026-12-01T09:05:00Z'
)
ON CONFLICT (id) DO NOTHING;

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

INSERT INTO proposal_documents (proposal_id, document_id) VALUES
  ('44444444-4444-4444-8444-444444444401', '66666666-6666-4666-8666-666666666601'),
  ('44444444-4444-4444-8444-444444444401', '66666666-6666-4666-8666-666666666604')
ON CONFLICT DO NOTHING;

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

INSERT INTO alerts (id, company_id, rule_id, kind, title, body, tender_id, created_at, read_at) VALUES
(
  '99999999-9999-4999-8999-999999999901',
  '11111111-1111-4111-8111-111111111111',
  '88888888-8888-4888-8888-888888888801',
  'correspondencia',
  'Novo concurso coberto pelo alvará no Centro',
  'A requalificação da Escola Básica de Celas cabe na 1.ª categoria, 1.ª subcategoria, classe 4.',
  '33333333-3333-4333-8333-333333333301',
  '2026-11-28T08:10:00Z',
  NULL
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO reminder_prefs (company_id, days_14, days_7, hours_72, hours_24)
VALUES ('11111111-1111-4111-8111-111111111111', true, true, true, true)
ON CONFLICT (company_id) DO NOTHING;
