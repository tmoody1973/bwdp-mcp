/** The wording the page prints beside figures (MOO-1018). The fixture holds the page's own lines. */
import { describe, expect, test } from "vitest";
import { extractNotes } from "../../scripts/lib/extract-notes.js";
import { ds } from "../helpers/ds.js";
import { NOTES_HTML as html } from "../helpers/page.js";

const without = (text: string) => {
  expect(html).toContain(text);
  return html.replace(text, "");
};

describe("extractNotes", () => {
  test("reads the page's exact wording", () => {
    expect(extractNotes(html).notes).toEqual({
      measures: {
        denial: "Covers all types of home loan. Does not account for income, credit or debt, so it does not show "
          + "why loans were denied.",
        nobroadband: "Includes homes with no computer. The earlier figure is much higher partly because home "
          + "internet grew quickly.",
        income: "Not compared over time because older figures are in older dollars.",
      },
      residentsIncludingOtherRaces: "Black residents, including those who are also another race.",
      countingOtherRaces: "counting those who are also another race",
      whoIsCounted: 'In most Census figures, "Black" means people who reported Black or African American as their '
        + "only race, including those who are also Hispanic. White residents are those who are not Hispanic, "
        + "except in home loan data. The Black Diaspora page also counts people who reported more than one group.",
      reliability: expect.stringContaining(
        "For school and home loan figures, we leave out places with fewer than 50 Black students or applicants "
          + "and mark those with fewer than 100.",
      ),
    });
  });

  test("the slices it keeps as a fixture give the same notes again", () => {
    const first = extractNotes(html);
    const second = extractNotes(first.slices);
    expect(second).toEqual(first);
  });

  test("the committed data holds the same notes", () => {
    expect(ds.bwdp.pageNotes).toEqual(extractNotes(html).notes);
  });

  test.each(["denial", "nobroadband", "income"])("fails naming the %s footnote when it is gone", (id) => {
    const removed = html.replace(new RegExp(`${id}:'[^']*',?`), "").replace(",};", "};");
    expect(removed).not.toBe(html);
    expect(() => extractNotes(removed)).toThrow(new RegExp(`nothing was updated.*measures.*${id}`, "s"));
  });

  test.each([
    ["const NOTE", "const NOTE="],
    ["the residents sentence", "including those who are also another race"],
    ["the larger statewide count phrase", "counting those who are also another race"],
    ["Who is counted", "<strong>Who is counted.</strong>"],
    ["Reliability", "<strong>Reliability.</strong>"],
  ])("fails naming %s when it is gone", (name, text) => {
    expect(() => extractNotes(without(text))).toThrow(`${name} not found`);
  });

  test("refuses a footnote written in a way it cannot read whole", () => {
    const changed = html.replace("income:'", "income:\"");
    expect(changed).not.toBe(html);
    expect(() => extractNotes(changed)).toThrow("const NOTE");
  });
});
