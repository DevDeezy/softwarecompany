import assert from "node:assert/strict";
import test from "node:test";
import { BASE_VERSION_FALLBACK, extractBaseVersion, fetchBaseDetail } from "./base-detail.js";

test("extractBaseVersion reads the live BASE version from detail HTML", () => {
  const html = `
    data: { type: "list_distritos", version: "159.0", country: id },
    data: { type: "detail_contratos", version: "159.0", id: id },
  `;
  assert.equal(extractBaseVersion(html), "159.0");
});

test("extractBaseVersion skips the placeholder 0.0 and falls back when the pattern shifts", () => {
  assert.equal(extractBaseVersion('version: "0.0"'), BASE_VERSION_FALLBACK);
  assert.equal(extractBaseVersion("<html>sem versão</html>"), BASE_VERSION_FALLBACK);
  assert.equal(extractBaseVersion('version: "0.0"\nversion: "160.1"'), "160.1");
});

test("fetchBaseDetail posts the version extracted from the detail page", async () => {
  const previousDelay = process.env.BASE_DETAIL_DELAY_MS;
  const previousFetch = globalThis.fetch;
  process.env.BASE_DETAIL_DELAY_MS = "0";
  const posts: { url: string; body: string }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if ((init?.method ?? "GET") === "GET") {
      return new Response('<script>type: "detail_contratos", version: "159.0", id: id</script>', {
        status: 200,
        headers: { "set-cookie": "session=abc; Path=/" },
      });
    }
    posts.push({ url, body: String(init?.body ?? "") });
    return new Response(JSON.stringify({
      documents: [{ description: "GTI VCFORM António Castelhanito_Contrato BASEGOV.pdf", id: 2653647 }],
    }), { status: 200 });
  }) as typeof fetch;
  try {
    const detail = await fetchBaseDetail("contratos", "16011305");
    assert.equal(posts.length, 1);
    assert.equal(posts[0]?.url, "https://www.base.gov.pt/Base4/pt/resultados/");
    const params = new URLSearchParams(posts[0]?.body);
    assert.equal(params.get("type"), "detail_contratos");
    assert.equal(params.get("version"), "159.0");
    assert.equal(params.get("id"), "16011305");
    assert.deepEqual(detail.documents, [{ description: "GTI VCFORM António Castelhanito_Contrato BASEGOV.pdf", id: 2653647 }]);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousDelay == null) delete process.env.BASE_DETAIL_DELAY_MS;
    else process.env.BASE_DETAIL_DELAY_MS = previousDelay;
  }
});
