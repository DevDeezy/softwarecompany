import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  baseAnnouncementUrl,
  mapDrAnnouncement,
  mergeRssFeeds,
  numericBaseId,
  parseDrListItem,
  parseDrRss,
  parseDrText,
} from "./dr-map.js";
import { isDrRefusal, nextDrDelayMs } from "./dr-client.js";

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/fixtures");

test("parses the Parte L RSS title, page and PDF links", () => {
  const html = readFileSync(path.join(fixtures, "dr-rss-sample.xml"), "utf8");
  const items = parseDrRss(html);
  assert.equal(items[0]?.announcementNumber, "29635/2026");
  assert.equal(items[0]?.publicationDate, "2026-12-21");
  assert.match(items[0]?.pageUrl ?? "", /diariodarepublica\.pt\/dr\/detalhe\/anuncio-procedimento\/29635-2026-/);
  const merged = mergeRssFeeds(items, [
    { ...items[0]!, pageUrl: null, pdfUrl: "https://files.diariodarepublica.pt/cp_hora/2026/12/245/419980292.pdf" },
  ]);
  assert.equal(merged[0]?.pdfUrl, "https://files.diariodarepublica.pt/cp_hora/2026/12/245/419980292.pdf");
});

test("maps a Diário da República announcement detail", () => {
  const detail = JSON.parse(readFileSync(path.join(fixtures, "dr-detail.json"), "utf8")) as {
    Texto: string;
  };
  const parsed = parseDrText(detail.Texto);
  assert.equal(parsed.authorityNif, "506361390");
  assert.equal(parsed.basePrice, 33216.5);
  assert.equal(parsed.deadline, "2026-12-19");
  assert.equal(parsed.deadlineTime, "23:59");
  assert.equal(parsed.cpvs[0]?.code, "33100000");
  assert.equal(parsed.originalAnnouncement, "28994/2026");
  assert.equal(parsed.executionMonths, 36);
  assert.equal(parsed.platform, "VORTAL");
  assert.match(parsed.nuts ?? "", /PT11A/);
  const mapped = mapDrAnnouncement({
    detail: JSON.parse(readFileSync(path.join(fixtures, "dr-detail.json"), "utf8")),
  });
  assert.ok(mapped);
  assert.equal(mapped.announcementNumber, "29635/2026");
  assert.equal(mapped.externalId, "1206561694");
  assert.equal(mapped.procedureType, "concurso-publico");
  assert.equal(mapped.actType, "Alteração ao anúncio");
  assert.equal(mapped.extra.originalAnnouncement, "28994/2026");
  assert.match(mapped.sourceUrl ?? "", /anuncio-procedimento\/29635-2026-1206561694/);
  assert.match(String(mapped.extra.pdfUrl), /\.pdf$/);
  const sections = mapped.extra.drSections as { title: string; fields: { label: string; value: string }[] }[];
  assert.ok(sections.some((section) => section.fields.some((field) => field.label === "NIPC" && field.value === "506361390")));
  assert.ok(sections.some((section) => section.fields.some((field) => field.label === "Prestação de caução")));
  assert.ok(sections.some((section) => section.fields.some((field) => /critério de adjudicação/i.test(section.title))));
});

test("reads a Parte L list row and builds the BASE announcement URL", () => {
  const rows = JSON.parse(readFileSync(path.join(fixtures, "dr-list-sample.json"), "utf8")) as Record<string, unknown>[];
  const item = parseDrListItem(rows[1]!);
  assert.equal(item?.announcementNumber, "29635/2026");
  assert.equal(item?.contractPublicId, "1206561694");
  assert.equal(numericBaseId("461654"), "461654");
  assert.equal(numericBaseId("29635/2026"), null);
  assert.equal(
    baseAnnouncementUrl("461654"),
    "https://www.base.gov.pt/Base4/pt/detalhe/?type=anuncios&id=461654",
  );
});

test("a plain procedimento maps without an original announcement", () => {
  const detail = JSON.parse(readFileSync(path.join(fixtures, "dr-detail.json"), "utf8")) as { Texto: string; Numero: string; Id: string };
  detail.Texto = detail.Texto.replace(/^Alteração[\s\S]*?\n\n/, "");
  const mapped = mapDrAnnouncement({ detail: detail as never });
  assert.equal(mapped?.actType, "Anúncio de procedimento");
  assert.equal(mapped?.extra.originalAnnouncement, undefined);
  assert.equal(mapped?.announcementNumber, "29635/2026");
});

test("DR announcements match an existing BASE tender by announcement number", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL indisponível");
    return;
  }
  const { pool, findTenderForDr } = await import("./store.js");
  const client = await pool.connect();
  const announcement = "39991/2026";
  try {
    await client.query(`DELETE FROM tenders WHERE announcement_number = $1`, [announcement]);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO tenders (source, external_id, title, contracting_authority_nif, announcement_number, publication_date)
       VALUES ('dados-gov', 'base-39991', 'Aquisição de cortinas antimicrobianas', '506361390', $1, '2026-12-21')
       RETURNING id::text`,
      [announcement],
    );
    const match = await findTenderForDr(client, {
      announcementNumber: announcement,
      authorityNif: "506361390",
      authorityName: "Unidade Local de Saúde de Matosinhos, EPE",
      title: "Aquisição de cortinas antimicrobianas para a ULSM",
      publicationDate: "2026-12-21",
      dreUrl: null,
    });
    assert.equal(match?.id, inserted.rows[0]?.id);
    assert.equal(match?.source, "dados-gov");
  } finally {
    await client.query(`DELETE FROM tenders WHERE announcement_number = $1`, [announcement]);
    client.release();
  }
});

test("DR refusal and delay stay polite", () => {
  assert.equal(isDrRefusal(403, "no"), true);
  assert.equal(isDrRefusal(200, ""), true);
  assert.equal(isDrRefusal(200, "<rss></rss>"), false);
  assert.equal(nextDrDelayMs(() => 0), 3000);
  assert.equal(nextDrDelayMs(() => 0.999999), 5500);
});
