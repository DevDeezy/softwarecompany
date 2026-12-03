const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchWithRetry(url: string, init: RequestInit = {}, attempts = 4): Promise<Response> {
  let wait = 500;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        headers: {
          "user-agent": "portico-ingestion/0.1",
          accept: "application/json",
          ...(init.headers ?? {}),
        },
        redirect: "follow",
      });
      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status} for ${url}`);
      } else {
        return response;
      }
    } catch (error) {
      lastError = error;
    }
    if (attempt === attempts) break;
    const jitter = Math.floor(Math.random() * 250);
    await sleep(wait + jitter);
    wait *= 2;
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
