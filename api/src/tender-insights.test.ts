import assert from "node:assert/strict";
import test from "node:test";
import { insightPrefixes, summarizeContracts } from "./tender-insights.js";

test("insight prefixes keep five and two digit CPV scopes", () => {
  assert.deepEqual(insightPrefixes(["45233140-2"]), { five: ["45233"], two: ["45"] });
});

test("insight summary uses only the contracts passed in", () => {
  const summary = summarizeContracts([
    {
      winnerNames: "Alfa",
      winnerNifs: ["500000001"],
      winners: [{ nif: "500000001", name: "Alfa" }],
      price: 80,
      basePrice: 100,
      executionDays: 40,
    },
    {
      winnerNames: "Alfa",
      winnerNifs: ["500000001"],
      winners: [{ nif: "500000001", name: "Alfa" }],
      price: 90,
      basePrice: 100,
      executionDays: 60,
    },
  ], "entity-cpv5");
  assert.equal(summary.matchedContracts, 2);
  assert.equal(summary.winners[0]?.nif, "500000001");
  assert.equal(summary.winners[0]?.wins, 2);
  assert.equal(Math.round((summary.averageDiscount ?? 0) * 1000) / 1000, 0.15);
  assert.equal(summary.averageAwardedValue, 85);
  assert.equal(summary.averageExecutionDays, 50);
});

test("tender insights include similar tenders from the live base", async (t) => {
  const base = process.env.API_TEST_URL ?? "http://127.0.0.1:8080";
  const health = await fetch(`${base}/api/v1/health`).catch(() => null);
  if (!health?.ok) {
    t.skip("API local indisponível");
    return;
  }
  const login = await fetch(`${base}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "detalhe.ui@example.com", password: "senha-segura-10" }),
  });
  if (!login.ok) {
    t.skip("Conta de teste local indisponível");
    return;
  }
  const token = (await login.json() as { token: string }).token;
  const headers = { authorization: `Bearer ${token}` };
  const tenders = await fetch(`${base}/api/v1/tenders?limit=1&status=all`, { headers });
  const page = await tenders.json() as { data: { id: string }[] };
  const tenderId = page.data[0]?.id;
  assert.ok(tenderId);
  const response = await fetch(`${base}/api/v1/tenders/${tenderId}/insights`, { headers });
  assert.equal(response.status, 200);
  const body = await response.json() as {
    insights: {
      similarTenders: { id: string; title: string; entityName: string | null; publicReference: string }[];
      similarTenderCount: number;
    };
  };
  assert.equal(Array.isArray(body.insights.similarTenders), true);
  assert.equal(typeof body.insights.similarTenderCount, "number");
  assert.equal(body.insights.similarTenders.every((item) => item.id !== tenderId && item.title && item.publicReference), true);
  assert.equal(body.insights.similarTenderCount >= body.insights.similarTenders.length, true);
});
