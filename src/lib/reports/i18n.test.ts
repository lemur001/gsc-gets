// The report language layer is English-only: normalization always lands on "en", and the
// English block titles every section (a missing title would render as "undefined").
import assert from "node:assert/strict";
import test from "node:test";
import { normalizeReportLang, REPORT_LANG_OPTIONS, REPORT_L, REPORT_FMT_INT } from "./i18n";
import { REPORT_SECTION_IDS } from "./sections";

test("normalizeReportLang always returns en", () => {
  for (const v of ["en", "nl", "pt", undefined, 42]) assert.equal(normalizeReportLang(v), "en");
});

test("REPORT_LANG_OPTIONS offers English only", () => {
  assert.deepEqual(REPORT_LANG_OPTIONS.map(o => o.value), ["en"]);
});

test("the English block titles every section", () => {
  const titles = REPORT_L.en.sectionTitles;
  for (const id of REPORT_SECTION_IDS) {
    assert.ok(typeof titles[id] === "string" && titles[id].trim().length > 0, id);
  }
});

test("integer formatting uses thousands separators", () => {
  assert.equal(REPORT_FMT_INT.en(1180), "1,180");
});
