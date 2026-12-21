import assert from "node:assert/strict";
import test from "node:test";
import { inPortugal, resolvePlace, type CacheRow, type GeocodeDeps } from "./geocode.js";

function memoryDeps(fetchImpl: typeof fetch = async () => {
  throw new Error("nominatim should not be called");
}): GeocodeDeps & { writes: number } {
  const cache = new Map<string, CacheRow>();
  const deps: GeocodeDeps & { writes: number } = {
    writes: 0,
    minIntervalMs: 0,
    fetchImpl,
    async readCache(key) {
      return cache.get(key) ?? null;
    },
    async writeCache(key, row) {
      deps.writes += 1;
      cache.set(key, row);
    },
  };
  return deps;
}

test("a known municipality is preferred to the district and does not call Nominatim", async () => {
  const hit = await resolvePlace(
    { municipality: "Matosinhos", district: "Porto", entity: "Unidade Local de Saúde de Matosinhos, EPE" },
    memoryDeps(),
  );
  assert.equal(hit?.precision, "municipality");
  assert.equal(hit?.label, "Matosinhos");
  assert.ok(hit && inPortugal(hit.lat, hit.lon));
});

test("an execution place names the concelho inside Portugal", async () => {
  const hit = await resolvePlace(
    { executionPlace: "Portugal, Coimbra, Coimbra", entity: "Universidade" },
    memoryDeps(),
  );
  assert.equal(hit?.label, "Coimbra");
  assert.notEqual(hit?.precision, "entity");
});

test("a bare country name falls through to the entity lookup", async () => {
  let calls = 0;
  const deps = memoryDeps(async () => {
    calls += 1;
    return new Response(JSON.stringify([{ lat: "38.748", lon: "-9.160", display_name: "Santa Maria, Lisboa, Portugal" }]), { status: 200 });
  });
  const hit = await resolvePlace({ executionPlace: "Portugal", entity: "Unidade Local de Saúde de Lisboa Ocidental, EPE" }, deps);
  assert.equal(calls, 1);
  assert.equal(hit?.precision, "entity");
  assert.match(hit?.label ?? "", /Santa Maria/);
});

test("the same entity query is stored and not requested again", async () => {
  let calls = 0;
  const deps = memoryDeps(async () => {
    calls += 1;
    return new Response(JSON.stringify([{ lat: "41.182", lon: "-8.689", display_name: "Matosinhos, Porto, Portugal" }]), { status: 200 });
  });
  const input = { entity: "Hospital de Magalhães Lemos" };
  const first = await resolvePlace(input, deps);
  const second = await resolvePlace(input, deps);
  assert.equal(calls, 1);
  assert.equal(deps.writes, 1);
  assert.equal(second?.lat, first?.lat);
});

test("a point outside Portugal is discarded and the map stays empty", async () => {
  const deps = memoryDeps(async () => new Response(JSON.stringify([{ lat: "0", lon: "0", display_name: "Ocean" }]), { status: 200 }));
  const hit = await resolvePlace({ entity: "Entidade sem morada" }, deps);
  assert.equal(hit, null);
});

test("a district-only record uses the district centroid", async () => {
  const hit = await resolvePlace({ district: "Distrito de Faro" }, memoryDeps());
  assert.equal(hit?.precision, "district");
  assert.equal(hit?.label, "Faro");
});
