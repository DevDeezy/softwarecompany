import assert from "node:assert/strict";
import test from "node:test";
import { gapDays, runDaysUntilRefusal } from "./portal-gap.js";
import {
  BaseRefusedError,
  REFUSAL_MESSAGE,
  RETRY_WAIT_MS,
  configurePortal,
  fetchPortalDetail,
  formQuery,
  isBaseRefusal,
  nextDelayMs,
  resetPortalForTests,
  searchPortal,
} from "./portal-client.js";

function html(kind: "search_contratos" | "search_anuncios", version: string, query: string) {
  return `<script>type: "${kind}",\nversion: "${version}",\nquery: "${query}",</script>`;
}

test("gap starts the day after the latest stored publication and includes today", () => {
  assert.deepEqual(gapDays("2026-11-29", "2026-12-03"), [
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
  ]);
  assert.deepEqual(gapDays("2026-12-02", "2026-12-03"), ["2026-12-03"]);
  assert.deepEqual(gapDays("2026-12-03", "2026-12-03"), []);
  assert.deepEqual(gapDays("2026-12-04", "2026-12-03"), []);
});

test("gap is capped at 7 days from the oldest missing day", () => {
  assert.deepEqual(gapDays("2026-11-01", "2026-12-03", 60), [
    "2026-11-02",
    "2026-11-03",
    "2026-11-04",
    "2026-11-05",
    "2026-11-06",
    "2026-11-07",
    "2026-11-08",
  ]);
  assert.equal(gapDays(null, "2026-12-03").length, 7);
  assert.equal(gapDays(null, "2026-12-03")[0], "2026-11-27");
  assert.equal(gapDays(null, "2026-12-03").at(-1), "2026-12-03");
});

test("delay stays between 3 and 5.5 seconds", () => {
  assert.equal(nextDelayMs(() => 0), 3000);
  assert.equal(nextDelayMs(() => 0.999999), 5500);
});

test("a null body is refused once, after 30 seconds, and the run stops", async () => {
  const calls: string[] = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  resetPortalForTests();
  configurePortal({
    random: () => 0,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    log: (line) => logs.push(line),
    fetchImpl: async (url, init) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if ((init?.method ?? "GET") === "GET") {
        const query = formQuery("contratos", "2026-12-03", "2026-12-03");
        return new Response(html("search_contratos", "152.0", query), { status: 200 });
      }
      return new Response("\t\t\t\t\tnull\r\n", { status: 200 });
    },
  });

  const seen: string[] = [];
  await assert.rejects(
    () => runDaysUntilRefusal(["2026-12-02", "2026-12-03"], async (day) => {
      seen.push(day);
      await searchPortal("contratos", day, day);
    }),
    (error: unknown) => error instanceof BaseRefusedError && error.message === REFUSAL_MESSAGE,
  );
  assert.deepEqual(seen, ["2026-12-02"]);
  assert.equal(calls.filter((call) => call.startsWith("POST")).length, 2);
  assert.equal(calls.length, 3);
  assert.ok(sleeps.includes(3000));
  assert.ok(sleeps.includes(RETRY_WAIT_MS));
  assert.equal(sleeps.filter((ms) => ms < 3000).length, 0);
  assert.deepEqual(logs, [REFUSAL_MESSAGE]);
});

test("search posts the captured contract form once when BASE answers", async () => {
  const posts: { url: string; body: string; headers: Record<string, string> }[] = [];
  resetPortalForTests();
  configurePortal({
    random: () => 0,
    sleep: async () => {},
    fetchImpl: async (url, init) => {
      const headers = Object.fromEntries(new Headers(init?.headers).entries());
      if ((init?.method ?? "GET") === "GET") {
        assert.equal(headers["user-agent"], "Portico/1.0 (+https://www.diogomendes.me)");
        const query = formQuery("contratos", "2026-12-03", "2026-12-03");
        return new Response(html("search_contratos", "152.0", query), { status: 200 });
      }
      posts.push({ url, body: String(init?.body), headers });
      return new Response(JSON.stringify({ total: 1, items: [{ id: 16053819 }] }), { status: 200 });
    },
  });
  const result = await searchPortal("contratos", "2026-12-03", "2026-12-03");
  assert.equal(result.items[0]?.id, 16053819);
  assert.equal(posts.length, 1);
  assert.equal(posts[0]?.url, "https://www.base.gov.pt/Base4/pt/resultados/");
  const params = new URLSearchParams(posts[0]?.body);
  assert.equal(params.get("type"), "search_contratos");
  assert.equal(params.get("version"), "152.0");
  assert.equal(
    params.get("query"),
    "tipo=0&tipocontrato=0&desdedatapublicacao=2026-12-03&atedatapublicacao=2026-12-03&pais=0&distrito=0&concelho=0",
  );
  assert.equal(params.get("sort"), "-publicationDate");
  assert.equal(params.get("page"), "0");
  assert.equal(params.get("size"), "25");
  assert.equal(posts[0]?.headers["x-requested-with"], "XMLHttpRequest");
  assert.equal(posts[0]?.headers["user-agent"], "Portico/1.0 (+https://www.diogomendes.me)");
  assert.equal(posts[0]?.headers["sec-ch-ua"], undefined);
});

test("announcement search uses the captured query and sort", async () => {
  let body = "";
  resetPortalForTests();
  configurePortal({
    random: () => 0,
    sleep: async () => {},
    fetchImpl: async (_url, init) => {
      if ((init?.method ?? "GET") === "GET") {
        const query = formQuery("anuncios", "2026-12-03", "2026-12-03");
        return new Response(html("search_anuncios", "152.0", query), { status: 200 });
      }
      body = String(init?.body);
      return new Response(JSON.stringify({ total: 1, items: [{ id: 461654 }] }), { status: 200 });
    },
  });
  const result = await searchPortal("anuncios", "2026-12-03", "2026-12-03");
  assert.equal(result.items[0]?.id, 461654);
  const params = new URLSearchParams(body);
  assert.equal(params.get("type"), "search_anuncios");
  assert.equal(
    params.get("query"),
    "tipocontrato=0&desdedatapublicacao=2026-12-03&atedatapublicacao=2026-12-03&tipoacto=0&tipomodelo=0",
  );
  assert.equal(params.get("sort"), "-drPublicationDate");
});

test("404 and a block page are refusals; a JSON list is not", () => {
  assert.equal(isBaseRefusal(404, "not found"), true);
  assert.equal(isBaseRefusal(403, "forbidden"), true);
  assert.equal(isBaseRefusal(429, "slow down"), true);
  assert.equal(isBaseRefusal(200, ""), true);
  assert.equal(isBaseRefusal(200, "<html><title>Request Rejected</title></html>"), true);
  assert.equal(isBaseRefusal(200, "<html>pesquisa search_contratos</html>"), false);
  assert.equal(isBaseRefusal(200, '{"total":0,"items":[]}'), false);
});

test("a refused detail stops after one retry and does not issue another request", async () => {
  let calls = 0;
  const sleeps: number[] = [];
  resetPortalForTests();
  configurePortal({
    random: () => 0,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      return new Response("null", { status: 200 });
    },
  });
  await assert.rejects(
    () => fetchPortalDetail("anuncios", "461654", "152.0"),
    (error: unknown) => error instanceof BaseRefusedError,
  );
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [RETRY_WAIT_MS]);
});
