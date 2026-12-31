/** Plain words that lead to a listed need when no listing uses the word itself. */
import { tokens } from "./programs.js";

const HOME = ["Buying or keeping a home"];
const CHILD_CARE = ["Paying for childcare", "Food and child care"];
const FOOD = ["Food and child care"];
const HEALTH = ["Health insurance", "BadgerCare Plus"];
const BABIES = ["Pregnancy and new babies"];
const RECORDS = ["Records and licenses"];
const REENTRY = ["Coming home"];
const WORK = ["Finding work"];

/**
 * These links are this project's own, not the site's. Add a word only when the need's own listings plainly
 * cover it, or are plainly the nearest thing listed. Needs are spelled as in the data.
 */
export const PROGRAM_WORDS: Readonly<Record<string, readonly string[]>> = {
  rent: HOME, renting: HOME, renter: HOME, eviction: HOME, evicted: HOME, landlord: HOME,
  mortgage: HOME, foreclosure: HOME,
  daycare: CHILD_CARE, "day care": CHILD_CARE, babysitter: CHILD_CARE,
  "food stamp": FOOD, snap: FOOD, groceries: FOOD, hungry: FOOD, hunger: FOOD,
  medicaid: HEALTH, uninsured: HEALTH, "health insurance": HEALTH, "health coverage": HEALTH,
  baby: BABIES, pregnant: BABIES, prenatal: BABIES, newborn: BABIES, infant: BABIES,
  expungement: RECORDS, expunge: RECORDS, "criminal record": RECORDS, felony: RECORDS,
  jail: REENTRY, incarcerated: REENTRY,
  wifi: ["Internet at home"], broadband: ["Internet at home"],
  dropout: ["High school equivalency"],
  unemployed: WORK, unemployment: WORK, hiring: WORK, employment: WORK,
  debt: ["Budget and credit"], bills: ["Budget and credit"],
  "research study": ["Joining a health study"],
};

/** The needs of every entry whose words are all in the request, filler and short words included. */
export function nearestNeeds(request: string): string[] {
  const words = new Set(tokens(request));
  const has = (word: string): boolean => words.has(word) || words.has(`${word}s`);
  return [...new Set(Object.entries(PROGRAM_WORDS)
    .filter(([key]) => key.split(" ").every(has))
    .flatMap(([, needs]) => needs))];
}
