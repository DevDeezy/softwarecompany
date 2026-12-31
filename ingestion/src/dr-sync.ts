import type pg from "pg";
import { contentHash } from "./canonical.js";
import {
  fetchDrDetail,
  listParteL,
  parteLId,
  serie2Diaries,
  DrRefusedError,
} from "./dr-client.js";
import { mapDrAnnouncement, parseDrListItem, type DrDetail } from "./dr-map.js";
import { addIsoDays, todayIso } from "./portal-gap.js";
import { finishRun, findTenderForDr, pool, startRun, upsertMappedTender, type RunCounts } from "./store.js";
import { rememberTenderDocuments } from "./source-documents.js";

function windowDays(days: number) {
  const end = todayIso();
  const start = addIsoDays(end, -(days - 1));
  const dates: string[] = [];
  for (let day = start; day <= end; day = addIsoDays(day, 1)) dates.push(day);
  return dates;
}

function log(line: string) {
  console.log(line);
}

export async function syncDr(days: number) {
  const dates = windowDays(days);
  log(`[dr] start days=${days} from ${dates[0]} to ${dates[dates.length - 1]}`);
  const runId = await startRun("dr-tenders");
  const counts: RunCounts = { fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0, failedCount: 0 };
  const byDay: Record<string, number> = {};
  const client = await pool.connect();
  try {
    for (const day of dates) {
      const diaries = await serie2Diaries(day);
      if (diaries.length === 0) {
        log(`[dr] day ${day}: sem diário`);
        continue;
      }
      let listedCount = 0;
      let newCount = 0;
      let matched = 0;
      for (const diary of diaries) {
        const parteId = await parteLId(diary);
        if (!parteId) continue;
        const listed = await listParteL(diary, parteId);
        listedCount += listed.items.length;
        for (const raw of listed.items) {
          const item = parseDrListItem(raw);
          counts.fetched += 1;
          if (!item) {
            counts.failedCount += 1;
            continue;
          }
          try {
            const detail = await fetchDrDetail(item.linkSitemap) as DrDetail;
            const mapped = mapDrAnnouncement({ detail, list: item });
            if (!mapped) {
              counts.failedCount += 1;
              continue;
            }
            const originalNumber = typeof mapped.extra.originalAnnouncement === "string" ? mapped.extra.originalAnnouncement : null;
            if (mapped.extra.alteration && originalNumber && originalNumber !== mapped.announcementNumber) {
              const original = await findTenderForDr(client, {
                announcementNumber: originalNumber,
                authorityNif: mapped.authorityNif,
                authorityName: mapped.authorityName,
                title: mapped.title,
                publicationDate: mapped.publicationDate,
                dreUrl: null,
              });
              if (original) {
                await applyAmendment(client, mapped);
                counts.updatedCount += 1;
                matched += 1;
                byDay[day] = (byDay[day] ?? 0) + 1;
                continue;
              }
            }
            const existing = await findTenderForDr(client, {
              announcementNumber: mapped.announcementNumber,
              authorityNif: mapped.authorityNif,
              authorityName: mapped.authorityName,
              title: mapped.title,
              publicationDate: mapped.publicationDate,
              dreUrl: mapped.sourceUrl,
            });
            const outcome = await upsertMappedTender(client, {
              source: "dre",
              mapped,
              hash: contentHash({ detail, list: item }),
              runId,
              district: typeof mapped.extra.district === "string" ? mapped.extra.district : null,
              municipality: typeof mapped.extra.municipality === "string" ? mapped.extra.municipality : null,
              deadlineTime: typeof mapped.extra.deadlineTime === "string" ? mapped.extra.deadlineTime : null,
            });
            byDay[day] = (byDay[day] ?? 0) + 1;
            if (outcome === "new" && !existing) {
              counts.newCount += 1;
              newCount += 1;
            } else if (outcome === "failed") {
              counts.failedCount += 1;
            } else {
              counts.updatedCount += outcome === "updated" ? 1 : 0;
              counts.unchangedCount += outcome === "unchanged" ? 1 : 0;
              matched += 1;
            }
            await rememberTenderDocuments(
              existing?.source ?? "dre",
              existing?.external_id ?? mapped.externalId,
              { extra: mapped.extra, piecesUrl: mapped.piecesUrl, sourceUrl: mapped.sourceUrl, pdfUrl: mapped.extra.pdfUrl },
            );
          } catch (error) {
            if (error instanceof DrRefusedError) throw error;
            counts.failedCount += 1;
            console.error(`[dr] item ${item.announcementNumber} failed: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      log(`[dr] day ${day}: ${listedCount} anúncios, ${newCount} new, ${matched} matched`);
    }
    const status = counts.failedCount > 0 ? "partial" : "succeeded";
    await finishRun(runId, status, counts, { days, dates, byDay, source: "diariodarepublica.pt" });
    log(`[dr] done fetched=${counts.fetched} new=${counts.newCount} updated=${counts.updatedCount} unchanged=${counts.unchangedCount} failed=${counts.failedCount}`);
    return { counts, byDay, dates };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(runId, "failed", counts, { days, dates, byDay }, message);
    throw error;
  } finally {
    client.release();
  }
}

async function applyAmendment(
  client: pg.PoolClient,
  mapped: NonNullable<ReturnType<typeof mapDrAnnouncement>>,
) {
  const originalNumber = typeof mapped.extra.originalAnnouncement === "string" ? mapped.extra.originalAnnouncement : null;
  if (!originalNumber || originalNumber === mapped.announcementNumber) return;
  const original = await findTenderForDr(client, {
    announcementNumber: originalNumber,
    authorityNif: mapped.authorityNif,
    authorityName: mapped.authorityName,
    title: mapped.title,
    publicationDate: mapped.publicationDate,
    dreUrl: null,
  });
  if (!original) return;
  const changes: Record<string, unknown> = {};
  if (mapped.deadline) changes.deadline = mapped.deadline;
  if (mapped.estimatedValue != null) changes.estimatedValue = mapped.estimatedValue;
  if (typeof mapped.extra.deadlineTime === "string") changes.deadlineTime = mapped.extra.deadlineTime;
  if (mapped.piecesUrl) changes.piecesUrl = mapped.piecesUrl;
  await client.query(
    `UPDATE tenders SET
       deadline = COALESCE($2, deadline),
       deadline_time = COALESCE($3, deadline_time),
       estimated_value = COALESCE($4, estimated_value),
       pieces_url = COALESCE($5, pieces_url),
       extra = extra || $6::jsonb,
       updated_at = now()
     WHERE id = $1`,
    [
      original.id,
      mapped.deadline,
      typeof mapped.extra.deadlineTime === "string" ? mapped.extra.deadlineTime : null,
      mapped.estimatedValue,
      mapped.piecesUrl,
      JSON.stringify({
        lastAmendment: mapped.announcementNumber,
        dreUrl: mapped.sourceUrl,
        pdfUrl: mapped.extra.pdfUrl ?? null,
      }),
    ],
  );
  await client.query(
    `INSERT INTO tender_dr_history (
       tender_id, announcement_number, original_announcement, kind, publication_date, dr_url, pdf_url, changes
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
     ON CONFLICT (tender_id, announcement_number, kind) DO UPDATE SET
       changes = EXCLUDED.changes,
       dr_url = EXCLUDED.dr_url,
       pdf_url = EXCLUDED.pdf_url`,
    [
      original.id,
      mapped.announcementNumber,
      originalNumber,
      "alteracao",
      mapped.publicationDate,
      mapped.sourceUrl,
      typeof mapped.extra.pdfUrl === "string" ? mapped.extra.pdfUrl : null,
      JSON.stringify(changes),
    ],
  );
}
