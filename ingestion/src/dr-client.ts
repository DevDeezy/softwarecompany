export const DR_USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
export const DR_REFUSAL_MESSAGE = "Diário da República refused, stopping until next run";
export const DR_RETRY_WAIT_MS = 30_000;

const BASE = "https://diariodarepublica.pt/dr";

export class DrRefusedError extends Error {
  constructor() {
    super(DR_REFUSAL_MESSAGE);
    this.name = "DrRefusedError";
  }
}

export function isDrRefusal(status: number, body: string) {
  if (status === 403 || status === 429 || status >= 500) return true;
  const trimmed = body.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("{") || trimmed.startsWith("[") || trimmed.startsWith("<rss") || trimmed.startsWith("<?xml")) {
    return false;
  }
  const head = trimmed.slice(0, 2000).toLowerCase();
  return head.includes("access denied")
    || head.includes("request rejected")
    || head.includes("captcha")
    || head.includes("attention required");
}

export function nextDrDelayMs(random: () => number = Math.random) {
  const base = 3000 + Math.floor(random() * 2001);
  const jitter = Math.floor(random() * 501);
  return base + jitter;
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
type Sleeper = (ms: number) => Promise<void>;

type Deps = {
  fetchImpl: FetchLike;
  sleep: Sleeper;
  random: () => number;
  log: (line: string) => void;
};

let deps: Deps = {
  fetchImpl: globalThis.fetch,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
  log: (line) => console.error(line),
};

let requested = false;
let csrf = "";
let moduleVersion = "";
const apiVersions = new Map<string, string>();

export function configureDr(overrides: Partial<Deps>) {
  deps = { ...deps, ...overrides };
}

export function resetDrForTests() {
  requested = false;
  csrf = "";
  moduleVersion = "";
  apiVersions.clear();
  deps = {
    fetchImpl: globalThis.fetch,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    random: Math.random,
    log: (line) => console.error(line),
  };
}

async function pace() {
  if (requested) await deps.sleep(nextDrDelayMs(deps.random));
  requested = true;
}

async function attempt(url: string, init: RequestInit = {}) {
  await pace();
  const headers = new Headers(init.headers);
  headers.set("user-agent", DR_USER_AGENT);
  headers.set("accept-language", "pt-PT");
  deps.log(`[dr] ${init.method ?? "GET"} ${url.replace("https://diariodarepublica.pt", "")}`);
  const response = await deps.fetchImpl(url, {
    ...init,
    headers,
    redirect: "follow",
    signal: AbortSignal.timeout(45_000),
  });
  return { status: response.status, body: await response.text() };
}

async function polite(url: string, init: RequestInit = {}) {
  let sawRefusal = false;
  let networkError: unknown;
  try {
    const first = await attempt(url, init);
    if (!isDrRefusal(first.status, first.body) && first.status < 400) return first;
    if (isDrRefusal(first.status, first.body)) sawRefusal = true;
  } catch (error) {
    networkError = error;
  }
  deps.log(`[dr] retry after ${DR_RETRY_WAIT_MS / 1000}s`);
  await deps.sleep(DR_RETRY_WAIT_MS);
  try {
    const second = await attempt(url, init);
    if (!isDrRefusal(second.status, second.body) && second.status < 400) return second;
    if (isDrRefusal(second.status, second.body)) sawRefusal = true;
  } catch (error) {
    networkError = networkError ?? error;
  }
  await deps.sleep(DR_RETRY_WAIT_MS * 2);
  try {
    const third = await attempt(url, init);
    if (!isDrRefusal(third.status, third.body) && third.status < 400) return third;
    if (isDrRefusal(third.status, third.body)) sawRefusal = true;
  } catch (error) {
    networkError = networkError ?? error;
  }
  if (sawRefusal) {
    deps.log(DR_REFUSAL_MESSAGE);
    throw new DrRefusedError();
  }
  throw networkError instanceof Error ? networkError : new Error(`DR request failed for ${url}`);
}

function extractApiVersion(js: string, action: string) {
  const pattern = new RegExp(
    `callDataAction\\(\\s*"${action}"\\s*,\\s*(?:"[0-9a-f-]{36}"\\s*,\\s*)?"[^"]+"\\s*,\\s*"([^"]+)"`,
  );
  return js.match(pattern)?.[1] ?? null;
}

async function handshake() {
  if (csrf && moduleVersion) return;
  const js = await polite(`${BASE}/scripts/OutSystems.js`);
  const token = js.body.match(/AnonymousCSRFToken\s*=\s*"([^"]+)"/)?.[1]
    ?? js.body.match(/"X-CSRFToken","([^"]+)"/)?.[1];
  if (!token) throw new Error("Não foi possível ler o token CSRF do Diário da República.");
  csrf = token;
  const version = await polite(`${BASE}/moduleservices/moduleversioninfo`);
  const parsed = JSON.parse(version.body) as { versionToken?: string } | { versionToken?: string }[];
  const record = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!record?.versionToken) throw new Error("Não foi possível ler a versão do Diário da República.");
  moduleVersion = record.versionToken;
}

async function apiVersion(script: string, action: string) {
  const cached = apiVersions.get(`${script}:${action}`);
  if (cached) return cached;
  const js = await polite(`${BASE}/scripts/${script}`);
  const version = extractApiVersion(js.body, action);
  if (!version) throw new Error(`O Diário da República já não declara ${action}.`);
  apiVersions.set(`${script}:${action}`, version);
  return version;
}

async function postAction(path: string, api: string, viewName: string, variables: Record<string, unknown>) {
  await handshake();
  const response = await polite(`${BASE}/${path}`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json; charset=UTF-8",
      "x-csrftoken": csrf,
      origin: "https://diariodarepublica.pt",
      referer: `${BASE}/home`,
    },
    body: JSON.stringify({
      versionInfo: { moduleVersion, apiVersion: api },
      viewName,
      screenData: { variables },
      clientVariables: {},
    }),
  });
  let payload: { data?: Record<string, unknown>; exception?: { message?: string } };
  try {
    payload = JSON.parse(response.body) as typeof payload;
  } catch {
    deps.log(DR_REFUSAL_MESSAGE);
    throw new DrRefusedError();
  }
  if (payload.exception) {
    deps.log(DR_REFUSAL_MESSAGE);
    throw new DrRefusedError();
  }
  return payload.data ?? {};
}

export async function fetchDrText(url: string) {
  const response = await polite(url, { headers: { accept: "application/xml,text/xml,text/html,*/*" } });
  return response.body;
}

export type DrDiary = {
  id: string;
  number: string;
  date: string;
  key: string;
  title: string;
  supplement: boolean;
};

function diaryFromRow(item: Record<string, unknown>, date: string): DrDiary {
  const title = String(item.Title ?? "");
  return {
    id: String(item.DiarioRepublicaId ?? ""),
    number: String(item.Numero ?? ""),
    date: String(item.DataPublicacao ?? date).slice(0, 10),
    key: String(item.LinkSitemap ?? "").split("/").pop() ?? "",
    title,
    supplement: /suplemento/i.test(title),
  };
}

export async function serie2Diaries(date: string) {
  const api = await apiVersion(
    "dr.Home.WB_Serie2_List.mvc.js",
    "DataActionObterDiarioDoDiaSerie2AndApplicationSettings",
  );
  const data = await postAction(
    "screenservices/dr/Home/WB_Serie2_List/DataActionObterDiarioDoDiaSerie2AndApplicationSettings",
    api,
    "Home.home",
    {
      DataSelecionada: date,
      _dataSelecionadaInDataFetchStatus: 1,
      IsPageTracked: false,
      _isPageTrackedInDataFetchStatus: 1,
    },
  );
  const list = ((data.DiarioByDiaList as { List?: Record<string, unknown>[] } | undefined)?.List) ?? [];
  return list
    .filter((item) => String(item.DataPublicacao ?? "").slice(0, 10) === date)
    .map((item) => diaryFromRow(item, date))
    .filter((item) => item.id);
}

export async function serie2Diary(date: string) {
  const diaries = await serie2Diaries(date);
  return diaries.find((item) => !item.supplement) ?? diaries[0] ?? null;
}

export async function parteLId(diary: { id: string; number: string; date: string; key: string; supplement?: boolean }) {
  const api = await apiVersion("dr.Home.ConteudoSerieII.mvc.js", "DataActionGetPartes");
  const data = await postAction(
    "screenservices/dr/Home/ConteudoSerieII/DataActionGetPartes",
    api,
    "Home.home",
    {
      DiarioRepublicaId: diary.id,
      _diarioRepublicaIdInDataFetchStatus: 1,
      DataSelecionada: diary.date,
      _dataSelecionadaInDataFetchStatus: 1,
      Numero: diary.number,
      _numeroInDataFetchStatus: 1,
      Key: diary.key,
      _keyInDataFetchStatus: 1,
      IsSuplemento: Boolean(diary.supplement),
      _isSuplementoInDataFetchStatus: 1,
    },
  );
  const parts = ((data.PartesListContrPub as { List?: Record<string, unknown>[] } | undefined)?.List) ?? [];
  const parte = parts.find((item) => String(item.Parte ?? "").toUpperCase() === "L") ?? parts[0];
  return parte ? String(parte.Id ?? "") : null;
}

function emptySearch() {
  return {
    tipoConteudo: { List: [], EmptyListItem: "" },
    serie: { List: [], EmptyListItem: "" },
    numero: "",
    ano: "0",
    suplemento: "0",
    dataPublicacao: "",
    dataPublicacaoDe: "1900-01-01",
    dataPublicacaoAte: "1900-01-01",
    parte: "",
    tipo: { List: [], EmptyListItem: "" },
    emissor: { List: [], EmptyListItem: "" },
    texto: "",
    sumario: "",
    entidadeProponente: { List: [], EmptyListItem: "" },
    numeroDR: "",
    paginaInicial: "0",
    paginaFinal: "0",
    dataAssinatura: "",
    dataDistribuicao: "",
    entidadePrincipal: { List: [], EmptyListItem: "" },
    entidadeEmitente: { List: [], EmptyListItem: "" },
    docType: "",
    anuncio: "",
    DataAssinaturaDe: "1900-01-01",
    DataAssinaturaAte: "1900-01-01",
    DataDistribuicaoDe: "1900-01-01",
    DataDistribuicaoAte: "1900-01-01",
    IsLegConsolidadaSelected: false,
    IsFromData: false,
    DescritorList: { List: [], EmptyListItem: "" },
  };
}

export async function listParteL(diary: { id: string; number: string; date: string; title: string }, parteId: string) {
  const api = await apiVersion(
    "dr.Legislacao_Conteudos.Conteudo_Det_Diario.mvc.js",
    "DataActionGetDadosAndApplicationSettings",
  );
  const data = await postAction(
    "screenservices/dr/Legislacao_Conteudos/Conteudo_Det_Diario/DataActionGetDadosAndApplicationSettings",
    api,
    "Legislacao_Conteudos.Conteudo_Detalhe",
    {
      Diplomas_DetalheConteudo: { List: [], EmptyListItem: {} },
      ParteIdAux: parteId,
      IsFinished: false,
      DiplomaIds: { List: [], EmptyListItem: "0" },
      ShowZoom: false,
      DiarioIdAux: diary.id,
      TipoConteudosBools: {
        AcordaosSTA: false, Atos1: false, Atos2: false, AtosSocietarios: false, DGAP: false,
        DGODOUT: false, DiarioRepublica: false, Jurisprudencia: false, Legacor: false, REGTRAB: false,
      },
      EmissorVar: "",
      PesquisaAvancada_Struct: emptySearch(),
      ResultsByPage: "",
      StartIndex: 0,
      MaxRecords: 500,
      SumarioCompleto: false,
      Emissor_DesignacaoAux: "",
      IsToPrintAux: false,
      HaveSubscription: false,
      SubscricaoServicoId: "0",
      DiarioId: diary.id,
      _diarioIdInDataFetchStatus: 1,
      ParteId: parteId,
      _parteIdInDataFetchStatus: 1,
      IsSerieI: false,
      _isSerieIInDataFetchStatus: 1,
      ScrollTo: "",
      _scrollToInDataFetchStatus: 1,
      CurrentZoom: "1",
      _currentZoomInDataFetchStatus: 1,
      Diario_DetalheConteudo: {
        Id: diary.id,
        Titulo: diary.title,
        Numero: diary.number,
        DataPublicacao: diary.date,
        Serie: "II",
        TipoConteudo: "DiarioRepublica",
      },
      _diario_DetalheConteudoInDataFetchStatus: 1,
    },
  );
  const items = ((data.DetalheConteudo as { List?: Record<string, unknown>[] } | undefined)?.List) ?? [];
  const count = Number(data.Count ?? items.length);
  if (count > items.length && items.length > 0) {
    let start = items.length;
    while (start < count && start < 2000) {
      const page = await postAction(
        "screenservices/dr/Legislacao_Conteudos/Conteudo_Det_Diario/DataActionGetDadosAndApplicationSettings",
        api,
        "Legislacao_Conteudos.Conteudo_Detalhe",
        {
          Diplomas_DetalheConteudo: { List: [], EmptyListItem: {} },
          ParteIdAux: parteId,
          IsFinished: false,
          DiplomaIds: { List: [], EmptyListItem: "0" },
          ShowZoom: false,
          DiarioIdAux: diary.id,
          TipoConteudosBools: {
            AcordaosSTA: false, Atos1: false, Atos2: false, AtosSocietarios: false, DGAP: false,
            DGODOUT: false, DiarioRepublica: false, Jurisprudencia: false, Legacor: false, REGTRAB: false,
          },
          EmissorVar: "",
          PesquisaAvancada_Struct: emptySearch(),
          ResultsByPage: "",
          StartIndex: start,
          MaxRecords: 500,
          SumarioCompleto: false,
          Emissor_DesignacaoAux: "",
          IsToPrintAux: false,
          HaveSubscription: false,
          SubscricaoServicoId: "0",
          DiarioId: diary.id,
          _diarioIdInDataFetchStatus: 1,
          ParteId: parteId,
          _parteIdInDataFetchStatus: 1,
          IsSerieI: false,
          _isSerieIInDataFetchStatus: 1,
          ScrollTo: "",
          _scrollToInDataFetchStatus: 1,
          CurrentZoom: "1",
          _currentZoomInDataFetchStatus: 1,
          Diario_DetalheConteudo: {
            Id: diary.id,
            Titulo: diary.title,
            Numero: diary.number,
            DataPublicacao: diary.date,
            Serie: "II",
            TipoConteudo: "DiarioRepublica",
          },
          _diario_DetalheConteudoInDataFetchStatus: 1,
        },
      );
      const next = ((page.DetalheConteudo as { List?: Record<string, unknown>[] } | undefined)?.List) ?? [];
      if (next.length === 0) break;
      items.push(...next);
      start += next.length;
    }
  }
  return { count, items };
}

export async function fetchDrDetail(linkSitemap: string) {
  const path = linkSitemap.replace(/^https?:\/\/[^/]+/, "");
  const parts = path.split("/").filter(Boolean);
  const tipo = parts.at(-2) ?? "anuncio-procedimento";
  const key = parts.at(-1) ?? "";
  const api = await apiVersion(
    "dr.Legislacao_Conteudos.Conteudo_Detalhe.mvc.js",
    "DataActionGetAllConteudoDetalheData",
  );
  const data = await postAction(
    "screenservices/dr/Legislacao_Conteudos/Conteudo_Detalhe/DataActionGetAllConteudoDetalheData",
    api,
    "Legislacao_Conteudos.Conteudo_Detalhe",
    {
      Tipo: tipo,
      _tipoInDataFetchStatus: 1,
      Key: key,
      _keyInDataFetchStatus: 1,
      ParteId: "0",
      _parteIdInDataFetchStatus: 1,
    },
  );
  const detail = data.DetalheConteudo;
  if (!detail || typeof detail !== "object") {
    deps.log(DR_REFUSAL_MESSAGE);
    throw new DrRefusedError();
  }
  return detail as Record<string, unknown>;
}
