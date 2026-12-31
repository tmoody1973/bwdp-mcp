/**
 * Every outside address this project may call, and the only function allowed to call one.
 * A connector asks by id; an address that is not listed here is refused before any request.
 */
export type LiveEndpoint = {
  /** The connector's id, as in TECH_SPEC 6.6. */
  id: string;
  /** The tracked sources (data/sources.json) this endpoint fills. */
  sourceIds: readonly string[];
  /** The whole address must match, from the scheme to the start of the query. */
  urlPattern: RegExp;
  timeoutMs: number;
  maxBytes: number;
  attribution: string;
};

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024;

export const LIVE_ENDPOINTS: readonly LiveEndpoint[] = [
  {
    id: "acs-summary-5yr",
    sourceIds: ["acs-core"],
    // 2024 is the 2020-2024 survey, 2019 the 2015-2019 one: the two periods the site publishes.
    urlPattern: /^https:\/\/api\.census\.gov\/data\/(2019|2024)\/acs\/acs5\?/,
    timeoutMs: TIMEOUT_MS,
    maxBytes: MAX_BYTES,
    attribution: "Census Bureau, American Community Survey",
  },
];

type Options = { fetcher?: typeof fetch; endpoints?: readonly LiveEndpoint[] };

/** The address without its query: keys travel in the query, so it is never shown. */
function shown(url: string): string {
  const parsed = URL.parse(url);
  return parsed ? `${parsed.origin}${parsed.pathname}` : "an address that could not be read";
}

/**
 * Fetches a listed address and returns its body as text. Throws when the address is not
 * listed, the source refuses, the answer is slow or too large. No error carries the query.
 */
export async function allowedFetch(id: string, url: string, options: Options = {}): Promise<string> {
  const { fetcher = fetch, endpoints = LIVE_ENDPOINTS } = options;
  const endpoint = endpoints.find((e) => e.id === id);
  if (!endpoint) throw new Error(`no live endpoint "${id}"`);
  if (!endpoint.urlPattern.test(url)) throw new Error(`${shown(url)} is not on the allowed list for "${id}"`);

  let response: Response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(endpoint.timeoutMs), redirect: "error" });
  } catch (cause) {
    const slow = cause instanceof Error && cause.name === "TimeoutError";
    // The cause is dropped on purpose: a network error's message can repeat the whole address.
    throw new Error(slow
      ? `${shown(url)} did not answer within ${endpoint.timeoutMs} ms`
      : `could not reach ${shown(url)}`);
  }
  if (!response.ok) throw new Error(`${shown(url)} answered ${response.status}`);
  const body = await response.text();
  // ponytail: reads, then measures. Fine for a known publisher; stream and cut off if a source is ever untrusted.
  if (Buffer.byteLength(body) > endpoint.maxBytes) {
    throw new Error(`${shown(url)} sent an answer larger than ${endpoint.maxBytes} bytes`);
  }
  return body;
}
