/** Plain words that lead to a listed need when no listing uses the word itself. */
import { tokens } from "./programs.js";

type Entry = { needs: readonly string[]; note?: string };

const lead = (...needs: string[]): Entry => ({ needs });
const HOME = lead("Buying or keeping a home");
/** The site's listing covers buying and falling behind, never renting; a test keeps this note true. */
const RENTING: Entry = {
  ...HOME,
  note: "This listing's description does not mention renting or eviction. Ask the agency whether it helps renters.",
};
const CHILD_CARE = lead("Paying for childcare", "Food and child care");
const FOOD = lead("Food and child care");
const HEALTH = lead("Health insurance", "BadgerCare Plus");
const BABIES = lead("Pregnancy and new babies");
const RECORDS = lead("Records and licenses");
const REENTRY = lead("Coming home");
const WORK = lead("Finding work");

/**
 * These links are this project's own, not the site's. Add a word only when the need's own listings plainly
 * cover it, or are plainly the nearest thing listed. Needs are spelled as in the data.
 */
export const PROGRAM_WORDS: Readonly<Record<string, Entry>> = {
  rent: RENTING, renting: RENTING, renter: RENTING, eviction: RENTING, evicted: RENTING,
  mortgage: HOME, foreclosure: HOME, foreclosed: HOME,
  daycare: CHILD_CARE, "day care": CHILD_CARE, babysitter: CHILD_CARE,
  "food stamp": FOOD, snap: FOOD, groceries: FOOD, hungry: FOOD, hunger: FOOD,
  medicaid: HEALTH, uninsured: HEALTH, "health insurance": HEALTH, "health coverage": HEALTH,
  baby: BABIES, pregnant: BABIES, prenatal: BABIES, newborn: BABIES, infant: BABIES,
  expungement: RECORDS, expunge: RECORDS, "criminal record": RECORDS, felony: RECORDS,
  incarcerated: REENTRY,
  wifi: lead("Internet at home"), broadband: lead("Internet at home"),
  dropout: lead("High school equivalency"),
  unemployed: WORK, hiring: WORK, employment: WORK,
  debt: lead("Budget and credit"),
  "research study": lead("Joining a health study"),
};

/** Every entry whose words are all in the request, filler and short words included. */
export function nearestEntries(request: string): Entry[] {
  const words = new Set(tokens(request));
  const has = (word: string): boolean => words.has(word) || words.has(`${word}s`);
  return Object.entries(PROGRAM_WORDS).filter(([key]) => key.split(" ").every(has)).map(([, entry]) => entry);
}
