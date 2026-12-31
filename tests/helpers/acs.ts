/** Serves the recorded Census answers, and refuses a request the fixture does not answer. */
import { readFileSync } from "node:fs";

export const acsFixture = (name: string): string =>
  readFileSync(new URL(`../fixtures/acs/${name}`, import.meta.url), "utf8");

export const fixtureFetcher = (seen: string[] = []): typeof fetch => (async (input: string | URL) => {
  const url = new URL(String(input));
  seen.push(url.href);
  const year = url.pathname.split("/")[2];
  const columns = url.searchParams.get("get")!.split(",");
  const table = columns[1]!.split("_")[0];
  const county = url.searchParams.get("for") === "county:*";
  if (url.searchParams.get("for") !== (county ? "county:*" : "state:55")) throw new Error("unexpected place");
  if (url.searchParams.get("in") !== (county ? "state:55" : null)) throw new Error("unexpected parent place");
  const body = acsFixture(`${table}-${year}-${county ? "county" : "state"}.json`);
  const [header] = JSON.parse(body) as string[][];
  const expected = [...columns, "state", ...(county ? ["county"] : [])];
  if (header!.join() !== expected.join()) throw new Error(`asked for ${columns.join()} but the fixture holds ${header!.join()}`);
  return new Response(body);
}) as typeof fetch;
