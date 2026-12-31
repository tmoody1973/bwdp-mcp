import { describe, expect, test, vi } from "vitest";
import { liveEndpointProblems } from "../../scripts/audit-sources.js";
import { allowedFetch, LIVE_ENDPOINTS, type LiveEndpoint } from "../../src/live/registry.js";

const ACS = "https://api.census.gov/data/2024/acs/acs5?get=group(B25003B)&for=state:55&key=SECRETKEY";
const answer = (body: string, status = 200): typeof fetch =>
  vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;

describe("allowedFetch", () => {
  test("a listed address goes through and returns the body", async () => {
    const fetcher = answer('[["NAME"]]');
    await expect(allowedFetch("acs-summary-5yr", ACS, { fetcher })).resolves.toBe('[["NAME"]]');
    expect(fetcher).toHaveBeenCalledOnce();
  });

  test.each([
    ["another host", "https://evil.example/data/2024/acs/acs5?get=NAME"],
    ["a look-alike host", "https://api.census.gov.evil.example/data/2024/acs/acs5?get=NAME"],
    ["a year the plan does not list", "https://api.census.gov/data/2023/acs/acs5?get=NAME"],
    ["another data set on the same host", "https://api.census.gov/data/2024/acs/acs1?get=NAME"],
    ["plain http", "http://api.census.gov/data/2024/acs/acs5?get=NAME"],
  ])("%s is refused before any request is made", async (_what, url) => {
    const fetcher = answer("[]");
    await expect(allowedFetch("acs-summary-5yr", url, { fetcher })).rejects.toThrow("not on the allowed list");
    expect(fetcher).not.toHaveBeenCalled();
  });

  test("an unknown connector id is refused", async () => {
    await expect(allowedFetch("nope", ACS, { fetcher: answer("[]") })).rejects.toThrow('no live endpoint "nope"');
  });

  test("an answer over the size limit is refused", async () => {
    const tiny: LiveEndpoint[] = [{ ...LIVE_ENDPOINTS[0]!, maxBytes: 10 }];
    await expect(allowedFetch("acs-summary-5yr", ACS, { fetcher: answer("x".repeat(11)), endpoints: tiny }))
      .rejects.toThrow("larger than 10 bytes");
  });

  test("an answer slower than the limit is refused", async () => {
    const quick: LiveEndpoint[] = [{ ...LIVE_ENDPOINTS[0]!, timeoutMs: 20 }];
    const never = ((_url: string, init?: RequestInit) => new Promise((_ok, fail) => {
      init?.signal?.addEventListener("abort", () => fail(init.signal!.reason));
    })) as unknown as typeof fetch;
    await expect(allowedFetch("acs-summary-5yr", ACS, { fetcher: never, endpoints: quick }))
      .rejects.toThrow("did not answer within 20 ms");
  });

  test("a refusal from the source is an error", async () => {
    await expect(allowedFetch("acs-summary-5yr", ACS, { fetcher: answer("no", 500) })).rejects.toThrow("answered 500");
  });

  test("no error ever carries the query string, where the key travels", async () => {
    const failing = (async () => { throw new Error(`connect failed for ${ACS}`); }) as unknown as typeof fetch;
    const never = ((_u: string, init?: RequestInit) => new Promise((_ok, fail) => {
      init?.signal?.addEventListener("abort", () => fail(init.signal!.reason));
    })) as unknown as typeof fetch;
    const cases = [
      allowedFetch("acs-summary-5yr", ACS, { fetcher: answer("no", 403) }),
      allowedFetch("acs-summary-5yr", ACS, { fetcher: failing }),
      allowedFetch("acs-summary-5yr", ACS, { fetcher: never, endpoints: [{ ...LIVE_ENDPOINTS[0]!, timeoutMs: 20 }] }),
      allowedFetch("acs-summary-5yr", ACS, { fetcher: answer("x".repeat(11)), endpoints: [{ ...LIVE_ENDPOINTS[0]!, maxBytes: 10 }] }),
      allowedFetch("acs-summary-5yr", `${ACS.replace("2024", "2023")}`, { fetcher: answer("[]") }),
    ];
    for (const failed of await Promise.allSettled(cases)) {
      expect(failed.status).toBe("rejected");
      const shown = String((failed as PromiseRejectedResult).reason) + String(((failed as PromiseRejectedResult).reason as Error).cause ?? "");
      expect(shown).not.toContain("SECRETKEY");
      expect(shown).not.toContain("key=");
    }
  });
});

describe("the list itself", () => {
  test("every entry keeps the spec's limits", () => {
    for (const e of LIVE_ENDPOINTS) {
      expect(e.timeoutMs).toBe(10_000);
      expect(e.maxBytes).toBe(2 * 1024 * 1024);
      expect(e.attribution).not.toBe("");
    }
  });

  test("audit: an entry that names an unknown source is a problem", () => {
    const known = new Set(["acs-core"]);
    expect(liveEndpointProblems(known)).toEqual([]);
    expect(liveEndpointProblems(known, [{ ...LIVE_ENDPOINTS[0]!, id: "x", sourceIds: ["ghost"] }]))
      .toEqual(['live endpoint "x" names a source that is not tracked: ghost']);
  });
});
