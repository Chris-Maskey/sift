import { isRecord } from "./graph.ts";

type Fetch = typeof fetch;

export const OSV_API = "https://api.osv.dev/v1";
export const KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
export const EPSS_API = "https://api.first.org/data/v1/epss";
export const GITHUB_API = "https://api.github.com";

/** The fields of an OSV record that the rules and the email use. Unknown fields are ignored. */
export type Vuln = {
  id: string;
  modified: string;
  aliases: string[];
  summary: string;
  withdrawn: boolean;
  /** GHSA `database_specific.severity`: "CRITICAL", "HIGH", "MODERATE" or "LOW". */
  severity?: string;
  /** Every `fixed` version, per affected package. */
  affected: { ecosystem: string; name: string; fixed: string[] }[];
};

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
export const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);

export type Source = "osv" | "kev" | "epss" | "github";

/** A failed or stale external source. The UI shows "no verdict" and names the source. */
export class SourceError extends Error {
  readonly source: Source;
  readonly status: number | undefined;
  constructor(source: Source, message: string, status?: number) {
    super(message);
    this.source = source;
    this.status = status;
  }
}

export async function getJson({ fetch, url, init }: { fetch: Fetch; url: string; init?: RequestInit }): Promise<unknown> {
  const source: Source = url.startsWith(OSV_API) ? "osv" : url.startsWith(EPSS_API) ? "epss" : url.startsWith(GITHUB_API) ? "github" : "kev";
  let response: Response;
  try {
    response = await fetch(url, init);
    // One retry for a server error: GitHub sometimes answers 500 on a large tree, then works.
    if (response.status >= 500) response = await fetch(url, init);
  } catch (error) {
    throw new SourceError(source, `${init?.method ?? "GET"} ${url} failed: ${String(error)}`);
  }
  if (!response.ok) throw new SourceError(source, `${init?.method ?? "GET"} ${url} failed: HTTP ${response.status}`, response.status);
  return response.json();
}

/** KEV and EPSS older than this give no verdict (README, Data sources). */
export const MAX_DATA_AGE_MS = 72 * 60 * 60 * 1000;

export function parseVuln(json: unknown): Vuln {
  if (!isRecord(json) || typeof json.id !== "string" || typeof json.modified !== "string") {
    throw new Error("OSV record without id or modified");
  }
  const severity = isRecord(json.database_specific) ? json.database_specific.severity : undefined;
  return {
    id: json.id,
    modified: json.modified,
    aliases: strings(json.aliases),
    summary: typeof json.summary === "string" ? json.summary : "",
    withdrawn: typeof json.withdrawn === "string",
    ...(typeof severity === "string" ? { severity: severity.toUpperCase() } : {}),
    affected: records(json.affected).flatMap((a) => {
      if (!isRecord(a.package) || typeof a.package.ecosystem !== "string" || typeof a.package.name !== "string") return [];
      const fixed = records(a.ranges).flatMap((r) => records(r.events).flatMap((e) => (typeof e.fixed === "string" ? [e.fixed] : [])));
      return [{ ecosystem: a.package.ecosystem, name: a.package.name, fixed }];
    }),
  };
}

// shortcut: OSV publishes no batch limit; 500 per request is a guess well under the commonly cited 1,000.
const OSV_BATCH = 500;

/** OSV IDs (and their `modified` times) that affect each purl. Follows per-query paging. */
export async function queryOsv({ fetch, purls }: { fetch: Fetch; purls: string[] }): Promise<Map<string, { id: string; modified: string }[]>> {
  const found = new Map<string, { id: string; modified: string }[]>(purls.map((p) => [p, []]));
  let pending: { purl: string; pageToken?: string }[] = purls.map((purl) => ({ purl }));
  while (pending.length > 0) {
    const next: typeof pending = [];
    for (let i = 0; i < pending.length; i += OSV_BATCH) {
      const batch = pending.slice(i, i + OSV_BATCH);
      const body = { queries: batch.map(({ purl, pageToken }) => ({ package: { purl }, ...(pageToken ? { page_token: pageToken } : {}) })) };
      const json = await getJson({ fetch, url: `${OSV_API}/querybatch`, init: { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } });
      const results = isRecord(json) ? records(json.results) : [];
      if (results.length !== batch.length) throw new Error("OSV querybatch returned the wrong number of results");
      results.forEach((result, j) => {
        const query = batch[j];
        if (!query) return;
        for (const v of records(result.vulns)) {
          if (typeof v.id === "string" && typeof v.modified === "string") found.get(query.purl)?.push({ id: v.id, modified: v.modified });
        }
        if (typeof result.next_page_token === "string") next.push({ purl: query.purl, pageToken: result.next_page_token });
      });
    }
    pending = next;
  }
  return found;
}

/** Full OSV records. A cached record is reused while its `modified` time is unchanged. */
export async function fetchVulns({ fetch, refs, cache = new Map() }: {
  fetch: Fetch;
  refs: { id: string; modified: string }[];
  cache?: ReadonlyMap<string, Vuln>;
}): Promise<Map<string, Vuln>> {
  const result = new Map<string, Vuln>();
  const missing = [...new Map(refs.map((r) => [r.id, r])).values()].filter((r) => {
    const cached = cache.get(r.id);
    if (cached && cached.modified === r.modified) result.set(r.id, cached);
    return !result.has(r.id);
  });
  // A few requests at a time, to stay polite to a free API.
  for (let i = 0; i < missing.length; i += 8) {
    const vulns = await Promise.all(
      missing.slice(i, i + 8).map(async (r) => parseVuln(await getJson({ fetch, url: `${OSV_API}/vulns/${encodeURIComponent(r.id)}` }))),
    );
    for (const v of vulns) result.set(v.id, v);
  }
  return result;
}

export type Kev = { cves: Set<string>; released: string };

export function parseKev(json: unknown): Kev {
  if (!isRecord(json) || !Array.isArray(json.vulnerabilities) || typeof json.dateReleased !== "string") {
    throw new Error("CISA KEV feed without vulnerabilities or dateReleased");
  }
  return {
    cves: new Set(records(json.vulnerabilities).flatMap((v) => (typeof v.cveID === "string" ? [v.cveID] : []))),
    released: json.dateReleased,
  };
}

/**
 * EPSS probability (0 to 1) for each CVE that has a score. The `cve` parameter must stay under
 * 2,000 characters, and the API returns at most 100 rows per page by default.
 */
export async function fetchEpss({ fetch, cves }: { fetch: Fetch; cves: string[] }): Promise<Map<string, number>> {
  const scores = new Map<string, number>();
  const batches: string[][] = [[]];
  for (const cve of [...new Set(cves)].sort()) {
    const current = batches.at(-1) ?? [];
    if (current.length >= 100 || [...current, cve].join(",").length > 1900) batches.push([cve]);
    else current.push(cve);
  }
  for (const batch of batches.filter((b) => b.length > 0)) {
    const json = await getJson({ fetch, url: `${EPSS_API}?cve=${batch.join(",")}` });
    for (const row of isRecord(json) ? records(json.data) : []) {
      const score = Number(row.epss);
      if (typeof row.cve === "string" && Number.isFinite(score)) scores.set(row.cve, score);
    }
  }
  return scores;
}

/** Most CVE IDs one KEV lookup accepts. */
export const KEV_LOOKUP_MAX = 2000;

export type KevSnapshot = { known: string[]; refreshedAt: number } | null;

/**
 * A `kevLookup` for checkPackages over a stored KEV copy (Convex `kev.lookup`): batches the
 * CVEs and applies the 72-hour rule. `onRefreshedAt` reports the data time for the proof footer.
 */
export function kevLookupFrom({ lookup, now = Date.now, onRefreshedAt }: {
  lookup: (cves: string[]) => Promise<KevSnapshot>;
  now?: () => number;
  onRefreshedAt?: (refreshedAt: number) => void;
}): (cves: string[]) => Promise<Set<string>> {
  return async (cves) => {
    const known = new Set<string>();
    for (let i = 0; i < cves.length; i += KEV_LOOKUP_MAX) {
      const snapshot = await lookup(cves.slice(i, i + KEV_LOOKUP_MAX)).catch((error: unknown) => {
        throw new SourceError("kev", String(error));
      });
      if (!snapshot || now() - snapshot.refreshedAt > MAX_DATA_AGE_MS) throw new SourceError("kev", "KEV data is missing or older than 72 hours");
      onRefreshedAt?.(snapshot.refreshedAt);
      for (const cve of snapshot.known) known.add(cve);
    }
    return known;
  };
}
