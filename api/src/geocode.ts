import { pool } from "./db.js";

export type GeoPrecision = "address" | "municipality" | "district" | "entity";

export type GeoPoint = {
  lat: number;
  lon: number;
  label: string;
  precision: GeoPrecision;
};

export type PlaceInput = {
  executionPlace?: string | null;
  municipality?: string | null;
  district?: string | null;
  entity?: string | null;
};

export type CacheRow = {
  lat: number | null;
  lon: number | null;
  label: string | null;
  precision: string | null;
};

export type GeocodeDeps = {
  readCache: (key: string) => Promise<CacheRow | null>;
  writeCache: (key: string, row: CacheRow) => Promise<void>;
  fetchImpl: typeof fetch;
  minIntervalMs?: number;
};

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "Portico/1.0 (+https://www.diogomendes.me)";

/** District and autonomous-region centroids. */
const DISTRICTS: [string, number, number][] = [
  ["Aveiro", 40.6405, -8.6538],
  ["Beja", 38.0156, -7.8652],
  ["Braga", 41.5454, -8.4265],
  ["Bragança", 41.806, -6.7567],
  ["Castelo Branco", 39.8223, -7.4931],
  ["Coimbra", 40.2033, -8.4103],
  ["Évora", 38.5714, -7.9093],
  ["Faro", 37.0194, -7.9322],
  ["Guarda", 40.5373, -7.2658],
  ["Leiria", 39.7436, -8.8071],
  ["Lisboa", 38.7223, -9.1393],
  ["Portalegre", 39.2967, -7.428],
  ["Porto", 41.1579, -8.6291],
  ["Santarém", 39.2362, -8.6859],
  ["Setúbal", 38.5244, -8.8882],
  ["Viana do Castelo", 41.6932, -8.8329],
  ["Vila Real", 41.3006, -7.7441],
  ["Viseu", 40.6566, -7.9122],
  ["Açores", 37.7412, -25.6756],
  ["Ilha de São Miguel", 37.7412, -25.6756],
  ["Madeira", 32.6669, -16.9241],
  ["Região Autónoma da Madeira", 32.6669, -16.9241],
  ["Região Autónoma dos Açores", 37.7412, -25.6756],
];

/** Larger municipalities and district capitals, preferred over the district pin. */
const MUNICIPALITIES: [string, number, number][] = [
  ["Lisboa", 38.7223, -9.1393],
  ["Porto", 41.1496, -8.6109],
  ["Vila Nova de Gaia", 41.1239, -8.6118],
  ["Amadora", 38.7538, -9.2308],
  ["Braga", 41.5454, -8.4265],
  ["Coimbra", 40.2033, -8.4103],
  ["Funchal", 32.6669, -16.9241],
  ["Setúbal", 38.5244, -8.8882],
  ["Almada", 38.679, -9.1569],
  ["Agualva-Cacém", 38.7704, -9.2988],
  ["Queluz", 38.7566, -9.2545],
  ["Rio Tinto", 41.1828, -8.5597],
  ["Barreiro", 38.6631, -9.0724],
  ["Aveiro", 40.6405, -8.6538],
  ["Corroios", 38.6295, -9.1496],
  ["Leiria", 39.7436, -8.8071],
  ["Faro", 37.0194, -7.9322],
  ["Évora", 38.5714, -7.9093],
  ["Viseu", 40.6566, -7.9122],
  ["Odivelas", 38.7927, -9.1838],
  ["Loures", 38.8309, -9.1684],
  ["Matosinhos", 41.1821, -8.6891],
  ["Gondomar", 41.1445, -8.5322],
  ["Guimarães", 41.4425, -8.2918],
  ["Oeiras", 38.697, -9.3017],
  ["Sintra", 38.8029, -9.3817],
  ["Cascais", 38.6979, -9.4215],
  ["Maia", 41.2357, -8.62],
  ["Santa Maria da Feira", 40.9254, -8.543],
  ["Vila Nova de Famalicão", 41.4079, -8.5198],
  ["Barcelos", 41.5388, -8.6151],
  ["Póvoa de Varzim", 41.3808, -8.7627],
  ["Vila do Conde", 41.3517, -8.7472],
  ["Espinho", 41.0076, -8.641],
  ["Valongo", 41.1828, -8.4986],
  ["Ovar", 40.8607, -8.6253],
  ["Figueira da Foz", 40.1508, -8.8618],
  ["Caldas da Rainha", 39.4032, -9.1384],
  ["Torres Vedras", 39.0912, -9.2586],
  ["Alcobaça", 39.5522, -8.9775],
  ["Tomar", 39.6019, -8.4092],
  ["Santarém", 39.2362, -8.6859],
  ["Abrantes", 39.4632, -8.1973],
  ["Castelo Branco", 39.8223, -7.4931],
  ["Guarda", 40.5373, -7.2658],
  ["Bragança", 41.806, -6.7567],
  ["Vila Real", 41.3006, -7.7441],
  ["Viana do Castelo", 41.6932, -8.8329],
  ["Beja", 38.0156, -7.8652],
  ["Portalegre", 39.2967, -7.428],
  ["Elvas", 38.8815, -7.1628],
  ["Portimão", 37.1365, -8.5377],
  ["Lagos", 37.102, -8.6742],
  ["Loulé", 37.1377, -8.0197],
  ["Albufeira", 37.0891, -8.2479],
  ["Olhão", 37.0261, -7.8411],
  ["Tavira", 37.1266, -7.6486],
  ["Ponta Delgada", 37.7412, -25.6756],
  ["Angra do Heroísmo", 38.6556, -27.219],
  ["Horta", 38.5347, -28.63],
  ["Seixal", 38.6404, -9.1014],
  ["Amora", 38.6298, -9.1186],
];

const districtByKey = new Map(DISTRICTS.map(([name, lat, lon]) => [foldPlace(name), { name, lat, lon }]));
const municipalityByKey = new Map(MUNICIPALITIES.map(([name, lat, lon]) => [foldPlace(name), { name, lat, lon }]));

export function foldPlace(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function inPortugal(lat: number, lon: number) {
  const mainland = lat >= 36.9 && lat <= 42.2 && lon >= -9.6 && lon <= -6.1;
  const madeira = lat >= 32.4 && lat <= 33.2 && lon >= -17.4 && lon <= -16.2;
  const acores = lat >= 36.8 && lat <= 39.8 && lon >= -31.4 && lon <= -24.8;
  return mainland || madeira || acores;
}

function clean(value: string | null | undefined) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text || null;
}

function vague(value: string) {
  const folded = foldPlace(value);
  return (
    !folded ||
    folded === "portugal" ||
    folded === "pt" ||
    folded === "uniao europeia" ||
    folded === "nao indicado" ||
    folded === "nao definido" ||
    folded === "n d" ||
    folded === "diversos" ||
    folded === "varios"
  );
}

function lookupKey(value: string) {
  return foldPlace(value).replace(/^(distrito|concelho|municipio) d[eoa] /, "");
}

function lookupBuiltin(value: string, precision: GeoPrecision) {
  const key = lookupKey(value);
  if (!key) return null;
  const municipality = municipalityByKey.get(key);
  const district = districtByKey.get(key);
  if (precision === "district" && district) {
    return { lat: district.lat, lon: district.lon, label: district.name, precision: "district" as const };
  }
  if (municipality) {
    return { lat: municipality.lat, lon: municipality.lon, label: municipality.name, precision: "municipality" as const };
  }
  if (district) {
    return { lat: district.lat, lon: district.lon, label: district.name, precision: "district" as const };
  }
  return null;
}

function partsOf(value: string) {
  return value
    .split(/[,;/]/)
    .map((part) => part.trim())
    .filter((part) => part && !vague(part));
}

function knownPart(value: string) {
  return lookupBuiltin(value, "municipality");
}

let gate: Promise<void> = Promise.resolve();
let lastNominatimAt = 0;

async function pace(minIntervalMs: number) {
  if (minIntervalMs <= 0) return;
  const run = gate.then(async () => {
    const wait = Math.max(0, minIntervalMs - (Date.now() - lastNominatimAt));
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastNominatimAt = Date.now();
  });
  gate = run.then(() => undefined, () => undefined);
  await run;
}

async function nominatim(text: string, fetchImpl: typeof fetch, minIntervalMs: number): Promise<GeoPoint | null> {
  await pace(minIntervalMs);
  const url = new URL(NOMINATIM);
  url.searchParams.set("q", text);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("countrycodes", "pt");
  url.searchParams.set("addressdetails", "0");
  const response = await fetchImpl(url, {
    headers: { "user-agent": USER_AGENT, "accept-language": "pt" },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const body = (await response.json()) as { lat?: string; lon?: string; display_name?: string }[];
  const first = body[0];
  if (!first) return null;
  const lat = Number(first.lat);
  const lon = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inPortugal(lat, lon)) return null;
  const label = (first.display_name ?? text).split(",").slice(0, 3).join(",").trim() || text;
  return { lat, lon, label, precision: "address" };
}

const defaultDeps: GeocodeDeps = {
  async readCache(key) {
    const result = await pool.query<CacheRow>(
      `SELECT lat, lon, label, precision FROM geocode_cache WHERE query_key = $1`,
      [key],
    );
    return result.rows[0] ?? null;
  },
  async writeCache(key, row) {
    await pool.query(
      `INSERT INTO geocode_cache (query_key, lat, lon, label, precision)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (query_key) DO NOTHING`,
      [key, row.lat, row.lon, row.label, row.precision],
    );
  },
  fetchImpl: globalThis.fetch,
  minIntervalMs: 1100,
};

async function cachedNominatim(text: string, precision: GeoPrecision, deps: GeocodeDeps): Promise<GeoPoint | null> {
  const key = foldPlace(text);
  if (!key) return null;
  let cached: CacheRow | null = null;
  try {
    cached = await deps.readCache(key);
  } catch {
    cached = null;
  }
  if (cached) {
    if (cached.lat == null || cached.lon == null) return null;
    if (!inPortugal(cached.lat, cached.lon)) return null;
    return {
      lat: cached.lat,
      lon: cached.lon,
      label: cached.label || text,
      precision,
    };
  }
  let hit: GeoPoint | null = null;
  let definitive = false;
  try {
    hit = await nominatim(text, deps.fetchImpl, deps.minIntervalMs ?? 1100);
    definitive = true;
  } catch {
    definitive = false;
  }
  if (!definitive) return null;
  try {
    await deps.writeCache(key, {
      lat: hit?.lat ?? null,
      lon: hit?.lon ?? null,
      label: hit?.label ?? null,
      precision,
    });
  } catch {
    // The page can still show a point found on this request.
  }
  return hit ? { ...hit, precision } : null;
}

export async function resolvePlace(input: PlaceInput, deps: GeocodeDeps = defaultDeps): Promise<GeoPoint | null> {
  const execution = clean(input.executionPlace);
  if (execution && !vague(execution)) {
    const pieces = partsOf(execution);
    const unknown = pieces.filter((part) => !knownPart(part));
    if (unknown.length > 0) {
      const remote = await cachedNominatim(execution, "address", deps);
      if (remote) return remote;
    }
    for (const part of [...pieces].reverse()) {
      const known = knownPart(part);
      if (known) return known.precision === "municipality" ? known : { ...known, precision: "address" };
    }
  }
  const municipality = clean(input.municipality);
  if (municipality && !vague(municipality)) {
    const known = lookupBuiltin(municipality, "municipality");
    if (known) return known;
    const remote = await cachedNominatim(municipality, "municipality", deps);
    if (remote) return remote;
  }
  const district = clean(input.district);
  if (district && !vague(district)) {
    const known = lookupBuiltin(district, "district");
    if (known) return known;
  }
  const entity = clean(input.entity);
  if (!entity || vague(entity)) return null;
  const knownEntity = lookupBuiltin(entity, "municipality");
  if (knownEntity) return { ...knownEntity, precision: "entity" };
  return cachedNominatim(entity, "entity", deps);
}

export function placeFromRecord(record: Record<string, unknown>, kind: "tender" | "contract"): PlaceInput {
  const extra = record.extra && typeof record.extra === "object" ? (record.extra as Record<string, unknown>) : {};
  const raw = record.raw && typeof record.raw === "object" ? (record.raw as Record<string, unknown>) : {};
  const local = raw.localExecucao;
  const localText = Array.isArray(local) ? local.map((item) => String(item)).filter(Boolean).join(", ") : null;
  return {
    executionPlace: text(record.executionPlace ?? record.execution_place ?? extra.executionPlace ?? localText),
    municipality: text(record.municipality ?? record.concelho ?? extra.municipality),
    district: text(record.district ?? record.distrito ?? extra.district),
    entity: text(
      kind === "contract"
        ? record.authorityName ?? record.authority_name
        : record.contracting_authority_name ?? record.authorityName ?? extra.authorityName,
    ),
  };
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
