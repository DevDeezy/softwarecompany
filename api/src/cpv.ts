import { pool } from "./db.js";

/**
 * Digit prefix used for CPV matching.
 * `45` and `45233` stay as typed. `45233140-2` and `452331402` both become
 * the 8-digit code, without the check digit. Fewer than two digits is ignored.
 */
export function cpvPrefix(value: string | null | undefined): string | null {
  if (!value) return null;
  const compact = value.trim().replace(/\s+/g, "");
  if (!compact) return null;
  const withCheck = compact.match(/^(\d{8})-(\d)$/);
  let digits = withCheck ? withCheck[1] : compact.replace(/\D/g, "");
  if (digits.length < 2) return null;
  if (digits.length > 8) digits = digits.slice(0, 8);
  // Official codes pad with zeros (45000000 is division 45). Drop that padding
  // so the prefix also matches descendants. Keep at least two digits (30000000 → 30).
  if (digits.length === 8) {
    const significant = digits.replace(/0+$/, "");
    digits = significant.length >= 2 ? significant : digits.slice(0, 2);
  }
  return digits;
}

/** Eight-digit stem, without the check digit. Used when subcodes stay out of the match. */
export function cpvExactStem(value: string | null | undefined): string | null {
  if (!value) return null;
  const compact = value.trim().replace(/\s+/g, "");
  if (!compact) return null;
  const withCheck = compact.match(/^(\d{8})-(\d)$/);
  let digits = withCheck ? withCheck[1] : compact.replace(/\D/g, "");
  if (digits.length < 2) return null;
  if (digits.length > 8) digits = digits.slice(0, 8);
  return digits;
}

/**
 * Reads repeated `cpv` params and comma lists.
 * `cpvSub=0` keeps each code exact. Otherwise a division such as 45000000-7
 * becomes the prefix 45 so the descendants match too.
 */
export function cpvPrefixesFromQuery(query: string): string[] {
  const params = new URLSearchParams(query);
  const exact = params.get("cpvSub") === "0";
  const prefixes: string[] = [];
  for (const value of params.getAll("cpv")) {
    for (const part of value.split(",")) {
      const prefix = exact ? cpvExactStem(part) : cpvPrefix(part);
      if (prefix && !prefixes.includes(prefix)) prefixes.push(prefix);
      if (prefixes.length >= 200) return prefixes;
    }
  }
  return prefixes;
}

export function cpvSuggestionParts(value: string) {
  const trimmed = value.trim();
  if (trimmed.length < 2) return { prefix: null as string | null, text: null as string | null };
  const prefix = cpvPrefix(trimmed);
  const text = /[A-Za-zÀ-ÿ]/.test(trimmed) ? trimmed : null;
  return { prefix, text };
}

function likeContains(value: string) {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export type CpvSuggestion = { code: string; description: string };

export async function suggestCpv(raw: string): Promise<CpvSuggestion[]> {
  const { prefix, text } = cpvSuggestionParts(raw);
  if (!prefix && !text) return [];
  const result = await pool.query<{ code: string; description: string }>(
    `WITH expanded AS (
       SELECT c.code, l.label
         FROM tenders t
         CROSS JOIN LATERAL unnest(t.cpv_codes) WITH ORDINALITY AS c(code, ord)
         LEFT JOIN LATERAL unnest(t.cpv_labels) WITH ORDINALITY AS l(label, ord)
           ON l.ord = c.ord
       UNION ALL
       SELECT c.code, l.label
         FROM contracts t
         CROSS JOIN LATERAL unnest(t.cpv_codes) WITH ORDINALITY AS c(code, ord)
         LEFT JOIN LATERAL unnest(t.cpv_labels) WITH ORDINALITY AS l(label, ord)
           ON l.ord = c.ord
     )
     SELECT (array_agg(code ORDER BY length(code) DESC))[1] AS code,
            coalesce(
              (array_agg(label ORDER BY length(label) DESC NULLS LAST)
                 FILTER (WHERE label IS NOT NULL AND btrim(label) <> ''))[1],
              ''
            ) AS description
       FROM expanded
      WHERE code IS NOT NULL
        AND btrim(code) <> ''
        AND (
          ($1::text IS NOT NULL AND split_part(code, '-', 1) LIKE $1 || '%')
          OR ($2::text IS NOT NULL AND label ILIKE $2 ESCAPE '\\')
        )
      GROUP BY split_part(code, '-', 1)
      ORDER BY split_part(code, '-', 1)
      LIMIT 20`,
    [prefix, text ? likeContains(text) : null],
  );
  return result.rows;
}
