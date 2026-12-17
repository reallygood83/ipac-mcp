import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultRange, ecosPeriod, ecosTimeToDate, ecosUrl, redactKey } from "../src/ecos.js";

test("ECOS period formats per cycle", () => {
  const d = new Date(Date.UTC(2026, 10, 20));
  assert.equal(ecosPeriod(d, "A"), "2026");
  assert.equal(ecosPeriod(d, "Q"), "2026Q4");
  assert.equal(ecosPeriod(d, "M"), "202611");
  assert.equal(ecosPeriod(d, "D"), "20261120");
  assert.equal(ecosPeriod(d, "SM"), "202611S2");
});

test("default ranges", () => {
  const now = new Date(Date.UTC(2026, 11, 17));
  assert.deepEqual(defaultRange("M", now), { start: "202412", end: "202612" });
  assert.deepEqual(defaultRange("D", now), { start: "20260918", end: "20261217" });
});

test("ECOS TIME to date", () => {
  assert.equal(ecosTimeToDate("20261105"), "2026-11-05");
  assert.equal(ecosTimeToDate("202611"), "2026-11-01");
  assert.equal(ecosTimeToDate("2026Q3"), "2026-07-01");
  assert.equal(ecosTimeToDate("bogus"), undefined);
});

test("the key in the URL path is redacted", () => {
  const url = ecosUrl("StatisticSearch", "MYKEY123", [1, 10, "722Y001", "M", "202401", "202412", "0101000"]);
  assert.equal(url, "https://ecos.bok.or.kr/api/StatisticSearch/MYKEY123/json/kr/1/10/722Y001/M/202401/202412/0101000");
  assert.equal(redactKey(`failed ${url}`, "MYKEY123").includes("MYKEY123"), false);
});
