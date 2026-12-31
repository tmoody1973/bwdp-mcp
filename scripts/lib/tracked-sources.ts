/**
 * The 47 sources the site tracks, in site order (`n` = site row - 1).
 * Mode, connector and cadence are copied from the TECH_SPEC 6.6 table.
 * The ids are public once the server is live: never change them. `name` is the
 * site's source name for that row, so a reordered sheet fails instead of moving ids.
 */
import type { Cadence, License } from "../../src/data/source-schema.js";

export interface TrackedSource {
  n: number;
  id: string;
  name: string;
  accessMode: "live" | "bulk" | "manual";
  connector: string;
  cadence: Cadence;
  license: License;
}

type Row = [n: number, id: string, name: string, accessMode: TrackedSource["accessMode"], connector: string, cadence: Cadence, license: License];

const ROWS: Row[] = [
  [1, "acs-core", "Census Bureau, American Community Survey", "bulk", "acs-summary-5yr (B25003B, B17001B, B17020B, C15002B, C27001B, B28009B, C23002B, B19013B)", "annual", "public-domain"],
  [2, "acs-diaspora", "Census Bureau, American Community Survey", "bulk", "acs-summary-5yr (B05006, B04006, B06004B, B03002)", "annual", "public-domain"],
  [3, "census-2020-dhc-a", "Census Bureau, 2020 Census Detailed DHC-A", "live", "census-2020-ddhca", "decennial", "public-domain"],
  [4, "census-business-nesd", "Census Bureau, business owner statistics", "bulk", "census-abs-nesd", "annual", "public-domain"],
  [5, "census-qwi", "Census Bureau, Quarterly Workforce Indicators", "bulk", "lehd-qwi", "quarterly", "public-domain"],
  [6, "hmda", "Consumer Financial Protection Bureau, home loan data (HMDA)", "live", "hmda-aggregations", "annual", "public-domain"],
  [7, "dpi-wisedash", "Wisconsin Department of Public Instruction, WISEdash", "bulk", "wisedash-downloads", "annual", "open"],
  [8, "wtcs", "Wisconsin Technical College System", "manual", "PDF parse + human review", "annual", "open"],
  [9, "county-health-rankings", "County Health Rankings", "bulk", "county-health-rankings-xlsx", "annual", "open"],
  [10, "wi-dhs-wish", "Wisconsin Department of Health Services, WISH", "manual", "WISH page scrape + review", "annual", "open"],
  [11, "wi-doc", "Wisconsin Department of Corrections", "manual", "DOC PDF parse + review", "monthly", "open"],
  [12, "acs-more", "Census Bureau, American Community Survey", "bulk", "acs-summary-5yr (B20002B, B19025B, B18101B, C21007B, C24010B)", "annual", "public-domain"],
  [13, "pums-diaspora-economy", "Census Bureau, survey person records", "bulk", "acs-pums-5yr (WI)", "annual", "public-domain"],
  [14, "census-business-abs", "Census Bureau, business owner statistics", "bulk", "census-abs", "annual", "public-domain"],
  [15, "hmda-loans", "Consumer Financial Protection Bureau, home loan data (HMDA)", "live", "hmda-aggregations", "annual", "public-domain"],
  [16, "cdc-brfss", "CDC, Behavioral Risk Factor Surveillance System", "live", "cdc-brfss (Socrata dttw-5yxu)", "annual", "public-domain"],
  [17, "naep", "Nation's Report Card", "live", "nces-naep", "biennial", "public-domain"],
  [18, "wi-dhs-state-health-assessment", "Wisconsin Department of Health Services, State Health Assessment", "manual", "PDF parse + review", "irregular", "open"],
  [19, "wi-dhs-hiv-sti", "Wisconsin Department of Health Services, HIV and STI reports", "manual", "PDF parse + review", "annual", "open"],
  [20, "nci-state-cancer-profiles", "National Cancer Institute, State Cancer Profiles", "manual", "State Cancer Profiles portal export", "irregular", "public-domain"],
  [21, "dcf-childcare-reports", "Department of Children and Families, childcare reports", "manual", "DCF web page + review", "monthly", "open"],
  [22, "state-dept-refugee-arrivals", "State Department, refugee arrivals", "manual", "State Dept refugee PDFs", "monthly", "public-domain"],
  [23, "homeland-security-green-cards", "Homeland Security, green cards", "manual", "DHS LPR xlsx", "annual", "public-domain"],
  [24, "cdc-sickle-cell", "CDC, Sickle Cell Data Collection", "manual", "Published report", "irregular", "public-domain"],
  [25, "wi-dhs-wic", "Wisconsin Department of Health Services, WIC report", "manual", "PDF parse + review", "annual", "open"],
  [26, "acs-families", "Census Bureau, American Community Survey", "bulk", "acs-summary-5yr (B17010B, C24010B)", "annual", "public-domain"],
  [27, "pums-jobs-families", "Census Bureau, survey person records", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [28, "hud-homeless-count-2025", "HUD, 2025 homeless count for Wisconsin", "manual", "HUD CoC PDF", "annual", "public-domain"],
  [29, "pew-religious-landscape", "Pew Research Center, Religious Landscape Study", "manual", "Registry only (Pew terms)", "irregular", "cite-only"],
  [30, "williams-institute", "Williams Institute, UCLA", "manual", "Registry only (UCLA terms)", "irregular", "cite-only"],
  [31, "clinicaltrials-gov", "ClinicalTrials.gov", "live", "clinicaltrials-gov-v2", "daily", "public-domain"],
  [32, "acf-child-care", "Federal Office of Child Care", "bulk", "acf-ccdf-xlsx", "annual", "public-domain"],
  [33, "nche-homeless-education", "National Center for Homeless Education", "manual", "PDF parse + review", "annual", "open"],
  [34, "eeoc-eeo1", "Equal Employment Opportunity Commission, EEO-1", "bulk", "eeoc-eeo1", "annual", "public-domain"],
  [35, "pums-jobs", "Census Bureau, survey person records", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [36, "pums-families", "Census Bureau, survey person records", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [37, "pums-diaspora", "Census Bureau, survey person records", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [38, "pums-childcare", "Census Bureau, survey person records", "bulk", "acs-pums-5yr", "annual", "public-domain"],
  [39, "dcf-licensed-directory", "Department of Children and Families, licensed directory", "bulk", "dcf-licensed-childcare-xlsx", "monthly", "open"],
  [40, "wi-dhs-birth-tables", "Wisconsin Department of Health Services, birth tables", "bulk", "dhs-birth-tables-xlsx", "annual", "open"],
  [41, "cdc-heart-disease", "CDC, heart disease deaths by county", "live", "cdc-socrata (mri7-5jtw)", "annual", "public-domain"],
  [42, "wi-dhs-health-tracking", "Wisconsin Department of Health Services, health tracking", "live", "dhs-asthma-csv", "annual", "open"],
  [43, "clinicaltrials-gov-results", "ClinicalTrials.gov, posted results", "live", "clinicaltrials-gov-v2 (results)", "continuous", "public-domain"],
  [44, "hud-ahar", "HUD, yearly homeless counts", "bulk", "hud-ahar-xlsb", "annual", "public-domain"],
  [45, "us-religion-census-2020", "2020 U.S. Religion Census", "manual", "Registry only", "decennial", "unknown"],
  [46, "cdc-brfss-orientation", "CDC, Behavioral Risk Factor Surveillance System", "bulk", "cdc-brfss-annual-files (orientation)", "annual", "public-domain"],
  [47, "state-federal-reports", "State and federal reports", "manual", "Report bundle (curated)", "irregular", "unknown"],
];

export const TRACKED: ReadonlyArray<Readonly<TrackedSource>> = ROWS.map(
  ([n, id, name, accessMode, connector, cadence, license]) => ({ n, id, name, accessMode, connector, cadence, license }),
);
