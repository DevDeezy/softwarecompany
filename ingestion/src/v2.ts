import { fetchWithRetry } from "./http.js";

const V2_URL = "https://www.base.gov.pt/APIBase2V2/GetInfoAnuncio";

export type V2Status = {
  status: "skipped" | "ok" | "rejected" | "unreachable";
  detail: string;
  httpStatus?: number;
};

export async function probeBaseV2(token: string | undefined): Promise<V2Status> {
  if (!token) {
    return {
      status: "skipped",
      detail: "IMPIC token missing — using dados.gov.pt yearly files only",
    };
  }
  try {
    const response = await fetchWithRetry(
      V2_URL,
      {
        headers: { _AcessToken: token },
        signal: AbortSignal.timeout(20_000),
      },
      2,
    );
    const text = (await response.text()).slice(0, 400);
    if (!response.ok || /token is required|invalid|unauthorized/i.test(text)) {
      return { status: "rejected", httpStatus: response.status, detail: text };
    }
    return { status: "ok", httpStatus: response.status, detail: "APIBase2V2 reachable" };
  } catch (error) {
    return {
      status: "unreachable",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}
