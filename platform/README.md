# Pórtico

Phase 1 of a B2B procurement workspace for Portuguese construction firms. The product UI is in European Portuguese. This folder is a Next.js app and is separate from the static marketing site at the repository root. Nothing in this phase calls a backend.

## What you can click through

The signed-in shell has a sidebar, a top bar, and a switch for the mock role and plan.

1. **Entrar** — pick a profile: Administrador, Gestor, or Colaborador. There is no password. The session stays in `localStorage` in this browser.
2. **Painel** — open tenders that match the company alvará, pipeline value, deadlines in the next 14 days, and documents about to expire. Administrators also see seats and plan.
3. **Concursos** — client-side search and filters: alvará category and subcategory, class, distrito, value range, deadline, contract type, and procedure. Each row opens a detail page.
4. **Resumo** — on the tender page, a plain-language block with the price, dates, guarantees, penalties, and obligations. It is written by hand for the demo. Plus and above.
5. **Alertas** — inbox, match rules (alvará subcategory, class range, distritos, minimum value), and deadline reminder windows.
6. **Cofre** — company documents with expiry states, a mock share link for a qualification pack, and subcontractor document collection. Sharing starts at Plus. Subcontractor requests start at Full.
7. **Propostas** — generate a draft from a tender, edit sections, keep version history, and press PDF or Word. Those exports only show a toast. Plus and above. The nav item shows a lock on Core.
8. **Definições** — plan cards (Core 40 €, Plus 70 €, Full 120 €, Enterprise 200 € per month, ex-VAT), seats, and the role matrix. An administrator can change the plan to see what each tier opens.

The public pack lives at `/partilha/dossie-tejo-norte-2026` under the app base path (`/softwarecompany/platform` on GitHub Pages). It does not require the mock session.

A read-only JSON view of the same tenders is `GET /api/concursos`. The screens do not depend on it. They import the TypeScript modules under `src/mock`.

## Mock company

Tejo & Norte Construções, S.A., alvará n.º 84721. Qualifications follow IMPIC categories and subcategories from Lei n.º 41/2015, and class ceilings from Portaria n.º 212/2022. Dates in the sample are anchored to **1 December 2026**, so expiry warnings stay stable.

Sample contracting authorities include municipalities, Infraestruturas de Portugal, Águas do Norte, the Metro de Lisboa, an ULS, the IHRU, a port authority, and the Universidade de Coimbra. Values are in euro. Regions are Portuguese distritos, plus the two autonomous regions in the filter list.

## Stack

- Next.js (App Router) and React
- TypeScript
- Tailwind CSS
- shadcn/ui

There is no NestJS, database, search engine, queue, scraper, model call, email, WhatsApp, or real authentication.

## Run it

From this directory:

```bash
npm install
npm run dev
```

Open [http://localhost:3000/softwarecompany/platform](http://localhost:3000/softwarecompany/platform). The base path matches the live GitHub Pages URL.

```bash
npm run build
```

`npm run build` writes a static export to `out/` (`output: 'export'`). GitHub Pages publishes that folder at `/softwarecompany/platform/` and keeps the Northline site at the repository root. `npm run lint` runs ESLint.
