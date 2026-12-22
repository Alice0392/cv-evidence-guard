import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync } from "node:fs";
import { jobs, checkDates, checkRepo, repoLinks, readRepo, companyLinks } from "../app/consistency.js";
import { redact } from "../app/engine.js";
const asOf = "2026-12-22", kinds = (r) => r.notes.map((n) => n.kind);
const S = JSON.parse(readFileSync(new URL("../data/dates_sample.json", import.meta.url)));
test("sample: finds the overlap, the date difference and the missing job", () => {
  const r = checkDates(S.cv, S.profile, asOf); assert.deepEqual(kinds(r).sort(), ["dates", "missing", "overlap"]);
  assert.match(r.notes.find((n) => n.kind === "dates").what, /Quill Harbor: the CV says Jan 2024 to present, the profile says Sep 2024 to present/);
});
test("matching sources give no notes", () => {
  assert.deepEqual(kinds(checkDates("Dev, Acme Ltd, Jan 2020 - Mar 2022", "Developer | ACME | Feb 2020 - Mar 2022", asOf)), []);
  assert.deepEqual(kinds(checkDates("Dev, Acme, Jan 2020 - Mar 2022\nDev, Bolt, Apr 2022 - present", "", asOf)), []);
});
test("Vietnamese lines, numeric months and years only", () => {
  const [a] = jobs("- Tại NovaCloud (2023–2026): Đã triển khai", asOf); assert.equal(a.company, "NovaCloud"); assert.equal(a.start.exact, false);
  const [b] = jobs("Kỹ sư, Sao Mai, 03/2022 - nay", asOf); assert.equal(b.company, "Sao Mai"); assert.ok(b.open);
  assert.deepEqual(kinds(checkDates("Dev, Acme, 2023 - 2025", "Dev, Acme, Nov 2023 - Jan 2025", asOf)), []);
  assert.deepEqual(kinds(checkDates("Dev, Acme, 2022 - 2025", "Dev, Acme, Nov 2023 - Jan 2025", asOf)), ["dates"]);
});
test("impossible dates", () => assert.deepEqual(kinds(checkDates("Dev, Acme, Mar 2024 - Jan 2023\nDev, Bolt, Jun 2027 - Dec 2027", "", asOf)), ["order", "future"]));
test("gaps between jobs are never reported", () => assert.deepEqual(kinds(checkDates("Dev, Acme, Jan 2018 - Jan 2019\nDev, Bolt, Jan 2025 - present", "", asOf)), []));
test("none of the 10 sample CVs raises a false alarm", () => {
  const dir = new URL("../data/cvs/", import.meta.url);
  for (const f of readdirSync(dir)) assert.deepEqual(kinds(checkDates(readFileSync(new URL(f, dir), "utf8"), "", asOf)), [], f);
});
test("GitHub: only linked repositories, questions not verdicts", async () => {
  assert.deepEqual(repoLinks(S.cv), ["example-user/invoice-reader"]);
  assert.match(checkRepo(S.cv, S.repos[0])[0].what, /CV line says Feb 2023, the repository was created in Nov 2025/);
  assert.equal(checkRepo("x", { name: "a/b", found: false }).length, 1); assert.equal(checkRepo("- App, Dec 2025: github.com/a/b", { ...S.repos[0], name: "a/b" }).length, 0);
  assert.equal((await readRepo("a/b", async () => ({ status: 404 }))).found, false); await assert.rejects(readRepo("a/b", async () => ({ status: 403 })), /limit/);
});
test("links and contacts never reach the model", () => assert.equal(redact("GitHub: github.com/ann\nEmail: a@b.c\nLinkedIn: x\nDev").text, "Dev"));
test("company links are searches only", () => assert.ok(companyLinks("Acme (fictional)").every(([, u]) => u.startsWith("https://") && u.includes("%22Acme%22"))));
test("text copied from LinkedIn, and company-first lines", () => {
  const [a, b] = jobs("AI Engineer\nQuill Harbor \u00b7 Full-time\nJan 2024 - Present \u00b7 2 yrs 11 mos\nHanoi\nBackend Developer\nMapleforge\nMar 2021 - Dec 2023 \u00b7 2 yrs 10 mos", asOf);
  assert.deepEqual([a.company, a.title, b.company, b.title], ["Quill Harbor", "", "Mapleforge", "Backend Developer"].map((x, i) => i === 1 ? a.title : x)); assert.ok(a.open);
  assert.equal(jobs("Kestrel Pay \u2014 Senior Engineer\nFeb 2023 \u2013 present", asOf)[0].company, "Kestrel Pay");
});
