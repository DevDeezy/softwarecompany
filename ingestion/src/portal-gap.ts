/** Days still missing after the latest publication already stored, at most 7. */

export function addIsoDays(iso: string, days: number) {
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`Data inválida: ${iso}`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function todayIso(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/**
 * From the day after `latest` through `today`, inclusive.
 * An empty database uses the last `cap` days ending today.
 * A gap longer than `cap` is truncated to the oldest `cap` missing days
 * so the next daily run continues where this one stopped.
 * `cap` is never more than 7.
 */
export function gapDays(latest: string | null, today: string, cap = 7) {
  const limited = Math.min(Math.max(Math.floor(cap), 1), 7);
  const end = today.slice(0, 10);
  const start = latest ? addIsoDays(latest, 1) : addIsoDays(end, -(limited - 1));
  if (start > end) return [];
  const days: string[] = [];
  for (let day = start; day <= end && days.length < limited; day = addIsoDays(day, 1)) {
    days.push(day);
  }
  return days;
}

/** Runs days in order. A thrown error, including a BASE refusal, stops the rest. */
export async function runDaysUntilRefusal(days: string[], step: (day: string) => Promise<void>) {
  for (const day of days) await step(day);
}
