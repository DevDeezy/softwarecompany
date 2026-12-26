import { contentHash } from "./canonical.js";
import {
  fetchDrDetail,
  listParteL,
  parteLId,
  serie2Diary,
  DrRefusedError,
} from "./dr-client.js";
import { mapDrAnnouncement, parseDrListItem, type DrDetail } from "./dr-map.js";
import { addIsoDays, todayIso } from "./portal-gap.js";
import { finishRun, pool, startRun, upsertMappedTender, type RunCounts } from "./store.js";
import { rememberTenderDocuments } from "./source-documents.js";

function windowDays(days: number) {
  const end = todayIso();
  const start = addIsoDays(end, -(days - 1));
  const dates: string[] = [];
  for (let day = start; day <= end; day = addIsoDays(day, 1)) dates.push(day);
  return dates;
}

export async function syncDr(days: number) {
  const dates = windowDays(days);
  const runId = await startRun("dr-tenders");
  const counts: RunCounts = { fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0, failedCount: 0 };
  const byDay: Record<string, number> = {};
  const client = await pool.connect();
  try {
    for (const day of dates) {
      const diary = await serie2Diary(day);
      if (!diary?.id) {
        console.log(JSON.stringify({ event: "dr-no-diary", day }));
        continue;
      }
      const parteId = await parteLId(diary);
      if (!parteId) {
        console.log(JSON.stringify({ event: "dr-no-parte-l", day, diary: diary.id }));
        continue;
      }
      const listed = await listParteL(diary, parteId);
      console.log(JSON.stringify({ event: "dr-day", day, diary: diary.id, listed: listed.items.length, count: listed.count }));
      for (const raw of listed.items) {
        const item = parseDrListItem(raw);
        counts.fetched += 1;
        if (!item) {
          counts.failedCount += 1;
          continue;
        }
        const already = await client.query<{ extra: Record<string, unknown> | null }>(
          `SELECT extra FROM tenders WHERE source = 'dre' AND external_id = $1`,
          [item.contractPublicId],
        );
        const storedSections = already.rows[0]?.extra?.drSections;
        if (Array.isArray(storedSections) && storedSections.length > 0) {
          await rememberTenderDocuments("dre", item.contractPublicId, { extra: already.rows[0]?.extra });
          counts.unchangedCount += 1;
          byDay[day] = (byDay[day] ?? 0) + 1;
          continue;
        }
        try {
          const detail = await fetchDrDetail(item.linkSitemap) as DrDetail;
          const mapped = mapDrAnnouncement({ detail, list: item });
          if (!mapped) {
            counts.failedCount += 1;
            continue;
          }
          if (mapped.extra.district && typeof mapped.extra.district === "string") {
            // district is stored on the tender row below via extra; upsert copies known columns only.
          }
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
          if (outcome === "new") counts.newCount += 1;
          else if (outcome === "updated") counts.updatedCount += 1;
          else if (outcome === "unchanged") counts.unchangedCount += 1;
          else counts.failedCount += 1;
        } catch (error) {
          if (error instanceof DrRefusedError) throw error;
          counts.failedCount += 1;
          console.error(JSON.stringify({ event: "dr-item-failed", number: item.announcementNumber, message: String(error) }));
        }
      }
    }
    const status = counts.failedCount > 0 ? "partial" : "succeeded";
    await finishRun(runId, status, counts, { days, dates, byDay, source: "diariodarepublica.pt" });
    console.log(JSON.stringify({ event: "dr-done", days, ...counts, byDay }));
    return { counts, byDay, dates };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(runId, "failed", counts, { days, dates, byDay }, message);
    throw error;
  } finally {
    client.release();
  }
}
