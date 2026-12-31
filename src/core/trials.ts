/** The site's copy of the Wisconsin study list, matched the way the site's own search box matches it. */
import type { Dataset } from "../data/load.js";
import { cleanSourceText } from "../server/envelope.js";
import type { Envelope } from "./types.js";

export type Study = NonNullable<Envelope["studies"]>[number];
type Stored = Dataset["bwdp"]["trials"]["studies"][number];

const MAX_CANDIDATES = 5;

/** The stored city name that `input` equals, ignoring case. */
export const trialCity = (ds: Dataset, input: string): string | undefined =>
  ds.bwdp.trials.cities.find((city) => city.toLowerCase() === input.trim().toLowerCase());

/** Enough shared letters to suggest a city: three would offer Chilton for Chicago. */
const SHARED_START = 4;
const bare = (text: string): string => text.toLowerCase().replace(/[\s.-]/g, "");

/** Suggestions only, for a city that matched nothing: nothing is ever searched with them. */
export function similarCities(ds: Dataset, input: string): string[] {
  const typed = bare(input);
  if (typed.length < 3) return [];
  const start = typed.slice(0, SHARED_START);
  return ds.bwdp.trials.cities.filter((city) => bare(city).startsWith(start)).slice(0, MAX_CANDIDATES);
}

/** The fifth stored item is a date the site never shows or explains, so it is left out. */
function toStudy([nctId, title, conditions, sites]: Stored, cities: string[], only: string | undefined): Study {
  return {
    nctId,
    title: cleanSourceText(title),
    conditions: conditions.map(cleanSourceText),
    url: `https://clinicaltrials.gov/study/${nctId}`,
    sites: sites
      .map(([name, index]) => ({ name: cleanSourceText(name), city: cities[index]! }))
      .filter((site) => only === undefined || site.city === only),
  };
}

/** Every match, in the data's order. An unknown city matches nothing. */
export function searchTrials(ds: Dataset, f: { condition?: string; city?: string }): Study[] {
  const { studies, cities } = ds.bwdp.trials;
  const words = f.condition?.trim().toLowerCase() ?? "";
  const city = f.city?.trim() ? trialCity(ds, f.city) : undefined;
  if (f.city?.trim() && city === undefined) return [];
  return studies
    .filter(([, title, conditions, sites]) =>
      `${title} ${conditions.join(" ")}`.toLowerCase().includes(words)
      && (city === undefined || sites.some(([, index]) => cities[index] === city)))
    .map((study) => toStudy(study, cities, city));
}
