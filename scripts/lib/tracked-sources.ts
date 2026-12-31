/**
 * The 47 sources the site tracks, in site order (`n` = site row - 1).
 * Mode, connector and cadence are copied from the TECH_SPEC 6.6 table.
 * The ids are public once the server is live: never change them.
 */
import type { Cadence, License } from "../../src/data/source-schema.js";

export interface TrackedSource {
  n: number;
  id: string;
  accessMode: "live" | "bulk" | "manual";
  connector: string;
  cadence: Cadence;
  license: License;
}

type Row = [n: number, id: string, accessMode: TrackedSource["accessMode"], connector: string, cadence: Cadence, license: License];

const ROWS: Row[] = [
  [1, "acs-core", "bulk", "acs-summary-5yr (B25003B, B17001B, B17020B, C15002B, C27001B, B28009B, C23002B, B19013B)", "annual", "public-domain"],
  [2, "acs-diaspora", "bulk", "acs-summary-5yr (B05006, B04006, B06004B, B03002)", "annual", "public-domain"],
  [3, "census-2020-dhc-a", "live", "census-2020-ddhca", "decennial", "public-domain"],
  [4, "census-business-nesd", "bulk", "census-abs-nesd", "annual", "public-domain"],
  [5, "census-qwi", "bulk", "lehd-qwi", "quarterly", "public-domain"],
  [6, "hmda", "live", "hmda-aggregations", "annual", "public-domain"],
  [7, "dpi-wisedash", "bulk", "wisedash-downloads", "annual", "open"],
  [8, "wtcs", "manual", "PDF parse + human review", "annual", "open"],
  [9, "county-health-rankings", "bulk", "county-health-rankings-xlsx", "annual", "open"],
  [10, "wi-dhs-wish", "manual", "WISH page scrape + review", "annual", "open"],
  [11, "wi-doc", "manual", "DOC PDF parse + review", "monthly", "open"],
  [12, "acs-more", "bulk", "acs-summary-5yr (B20002B, B19025B, B18101B, C21007B, C24010B)", "annual", "public-domain"],
  [13, "pums-diaspora-economy", "bulk", "acs-pums-5yr (WI)", "annual", "public-domain"],
  [14, "census-business-abs", "bulk", "census-abs", "annual", "public-domain"],
  [15, "hmda-loans", "live", "hmda-aggregations", "annual", "public-domain"],
  [16, "cdc-brfss", "live", "cdc-brfss (Socrata dttw-5yxu)", "annual", "public-domain"],
  [17, "naep", "live", "nces-naep", "biennial", "public-domain"],
  [18, "wi-dhs-state-health-assessment", "manual", "PDF parse + review", "irregular", "open"],
  [19, "wi-dhs-hiv-sti", "manual", "PDF parse + review", "annual", "open"],
  [20, "nci-state-cancer-profiles", "manual", "State Cancer Profiles portal export", "irregular", "public-domain"],
  [21, "dcf-childcare-reports", "manual", "DCF web page + review", "monthly", "open"],
  [22, "state-dept-refugee-arrivals", "manual", "State Dept refugee PDFs", "monthly", "public-domain"],
  [23, "homeland-security-green-cards", "manual", "DHS LPR xlsx", "annual", "public-domain"],
  [24, "cdc-sickle-cell", "manual", "Published report", "irregular", "public-domain"],
  [25, "wi-dhs-wic", "manual", "PDF parse + review", "annual", "open"],
  [26, "acs-families", "bulk", "acs-summary-5yr (B17010B, C24010B)", "annual", "public-domain"],
  [27, "pums-jobs-families", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [28, "hud-homeless-count-2025", "manual", "HUD CoC PDF", "annual", "public-domain"],
  [29, "pew-religious-landscape", "manual", "Registry only (Pew terms)", "irregular", "cite-only"],
  [30, "williams-institute", "manual", "Registry only (UCLA terms)", "irregular", "cite-only"],
  [31, "clinicaltrials-gov", "live", "clinicaltrials-gov-v2", "daily", "public-domain"],
  [32, "acf-child-care", "bulk", "acf-ccdf-xlsx", "annual", "public-domain"],
  [33, "nche-homeless-education", "manual", "PDF parse + review", "annual", "open"],
  [34, "eeoc-eeo1", "bulk", "eeoc-eeo1", "annual", "public-domain"],
  [35, "pums-jobs", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [36, "pums-families", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [37, "pums-diaspora", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [38, "pums-childcare", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [39, "dcf-licensed-directory", "bulk", "dcf-licensed-childcare-xlsx", "monthly", "open"],
  [40, "wi-dhs-birth-tables", "bulk", "dhs-birth-tables-xlsx", "annual", "open"],
  [41, "cdc-heart-disease", "live", "cdc-socrata (mri7-5jtw)", "annual", "public-domain"],
  [42, "wi-dhs-health-tracking", "live", "dhs-asthma-csv", "annual", "open"],
  [43, "clinicaltrials-gov-results", "live", "clinicaltrials-gov-v2 (results)", "continuous", "public-domain"],
  [44, "hud-ahar", "bulk", "hud-ahar-xlsb", "annual", "public-domain"],
  [45, "us-religion-census-2020", "manual", "Registry only", "decennial", "unknown"],
  [46, "cdc-brfss-orientation", "bulk", "cdc-brfss-annual-files (orientation)", "annual", "public-domain"],
  [47, "state-federal-reports", "manual", "Report bundle (curated)", "irregular", "unknown"],
];

export const TRACKED: ReadonlyArray<Readonly<TrackedSource>> = ROWS.map(
  ([n, id, accessMode, connector, cadence, license]) => ({ n, id, accessMode, connector, cadence, license }),
);
