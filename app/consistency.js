import { RANGE, POINT, MON, point, now } from "./engine.js";
// Dates and sources check. Plain code, no model. It compares what the candidate gave and writes questions.
// It never changes a "met" or "not proven" result, never says a CV is false, and never looks a person up.
export const fmt = (at, exact = true) => exact ? `${Object.keys(MON)[at % 12].replace(/^./, (c) => c.toUpperCase())} ${Math.floor(at / 12)}` : String(Math.floor(at / 12));
const key = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\((?:fictional)\)/g, "")
  .replace(/\b(inc|ltd|llc|jsc|corp|co|company|cong ty|tnhh|cp|group|gmbh)\b\.?/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

// Jobs are lines with a date range: "Title, Company, Jan 2022 - present" or "Tại Company (2023-2026): ...".
const ROLE = /engineer|developer|analyst|manager|specialist|designer|lead|intern|recruiter|consultant|head|director|assistant|officer|executive|kỹ sư|chuyên viên|nhân viên|trưởng|quản lý|lập trình/i;
const KIND = /^(full[- ]?time|part[- ]?time|contract|freelance|internship|self-employed|seasonal|toàn thời gian|bán thời gian|thực tập)$/i;
const split = (t) => t.split(/\s*[,|\u2022\u00b7]\s*|\s+[\u2013\u2014-]\s+/).map((x) => x.replace(/^[\s*:-]+|[\s:.-]+$/g, "")).filter((x) => x && !KIND.test(x));
export function jobs(text, asOf) {
  const out = [], lines = String(text).replace(/\r/g, "").split("\n").filter((l) => l.trim());
  lines.forEach((raw, i) => {
    const m = raw.match(RANGE); if (!m) return;
    const start = point(m, 1), open = !!m[6], end = open ? { at: now(asOf), exact: true } : point(m, 7);
    const rest = (raw.slice(0, m.index) + " " + raw.slice(m.index + m[0].length)).replace(/\(\s*\)/g, "").replace(/\(fictional\)/gi, "")
      .replace(/(\d+\s*(years?|yrs?|months?|mos?|năm|tháng)\b[\s,]*)+/giu, "");
    const at = rest.match(/(?:^|\s)(?:at|tại)\s+([^,:(|]+)/iu);
    let parts = split(rest), title = "";
    // Dates on their own line: the company is on the line above, as in text copied from LinkedIn.
    if (!at && !parts.length && i > 0 && !RANGE.test(lines[i - 1]) && lines[i - 1].length < 100) { parts = split(lines[i - 1]); if (parts.length === 1 && i > 1 && ROLE.test(lines[i - 2])) title = lines[i - 2].trim(); }
    const pick = parts.length > 1 ? (ROLE.test(parts[0]) || !ROLE.test(parts[1]) ? 1 : 0) : 0;
    const company = (at ? at[1] : parts[pick] || "").trim();
    if (company) out.push({ company, title: at ? "" : title || (parts.length > 1 ? parts[1 - pick] : ""), start, end, open, line: raw.trim() });
  });
  return out;
}
const span = (j) => `${fmt(j.start.at, j.start.exact)} to ${j.open ? "present" : fmt(j.end.at, j.end.exact)}`;
const differ = (a, b, slack) => a.exact && b.exact ? Math.abs(a.at - b.at) > slack : Math.floor(a.at / 12) !== Math.floor(b.at / 12);

export function checkDates(cv, profile, asOf, slack = 2) {
  const mine = jobs(cv, asOf), other = profile && profile.trim() ? jobs(profile, asOf) : null, notes = [];
  const add = (kind, what, question) => notes.push({ kind, what, question });
  for (const j of mine) {
    if (!j.open && j.end.at < j.start.at) add("order", `${j.company}: the end date is before the start date (${span(j)}).`, `What are the correct dates for your job at ${j.company}?`);
    else if (j.start.at > now(asOf)) add("future", `${j.company}: the start date is in the future (${span(j)}).`, `Has your job at ${j.company} started yet?`);
  }
  for (let a = 0; a < mine.length; a++) for (let b = a + 1; b < mine.length; b++) {
    const [x, y] = [mine[a], mine[b]]; if (![x.start, x.end, y.start, y.end].every((p) => p.exact) || key(x.company) === key(y.company)) continue;
    const months = Math.min(x.end.at, y.end.at) - Math.max(x.start.at, y.start.at);
    if (months > slack) add("overlap", `${x.company} and ${y.company} overlap by about ${months} months.`, `Were the jobs at ${x.company} and ${y.company} at the same time, for example part time or contract?`);
  }
  if (other) for (const j of mine) {
    const k = key(j.company), same = other.filter((o) => { const q = key(o.company); return q && k && (q === k || ` ${q} `.includes(` ${k} `) || ` ${k} `.includes(` ${q} `)); });
    if (!same.length) { if (other.length) add("missing", `${j.company} is in the CV but not in the profile text.`, `Your profile does not list ${j.company}. Is it out of date?`); continue; }
    if (!same.some((o) => !differ(j.start, o.start, slack) && (j.open && o.open || j.open === o.open && !differ(j.end, o.end, slack))))
      add("dates", `${j.company}: the CV says ${span(j)}, the profile says ${same.map(span).join(" and ")}.`, `Which dates are right for ${j.company}?`);
  }
  return { jobs: mine, profileJobs: other, notes };
}

// Only repositories the candidate linked in the CV. Public facts only.
export function repoLinks(cv) {
  return [...new Set([...String(cv).matchAll(/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/g)].map((m) => `${m[1]}/${m[2].replace(/(\.git|\.)$/, "")}`))].slice(0, 5);
}
export async function readRepo(name, fetchFn = fetch) {
  const res = await fetchFn(`https://api.github.com/repos/${name}`, { headers: { accept: "application/vnd.github+json" } });
  if (res.status === 404) return { name, found: false };
  if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? "GitHub's hourly limit is used up. Try again later." : `GitHub returned HTTP ${res.status}.`);
  const b = await res.json(); return { name, found: true, created: b.created_at, pushed: b.pushed_at, fork: !!b.fork };
}
export function checkRepo(cv, repo) {
  const notes = [], add = (what, question) => notes.push({ kind: "github", what, question });
  if (!repo.found) { add(`${repo.name}: no public repository at this link. It may be private, renamed or deleted.`, `Could you share a working link to ${repo.name}, or show it in the interview?`); return notes; }
  if (repo.fork) add(`${repo.name} is a fork of another project.`, `Which parts of ${repo.name} did you write?`);
  const line = String(cv).split("\n").find((l) => l.includes(repo.name)) || "";
  const d = new Date(repo.created), made = d.getUTCFullYear() * 12 + d.getUTCMonth();
  const m = line.match(new RegExp(POINT, "iu")), said = m && point(m, 1);
  if (said && (said.exact ? made - said.at > 2 : Math.floor(made / 12) > Math.floor(said.at / 12)))
    add(`${repo.name}: the CV line says ${fmt(said.at, said.exact)}, the repository was created in ${fmt(made)}.`, `Was ${repo.name} moved from another place, or started later than the CV says?`);
  return notes;
}

// Links for a person to open. The tool does not decide whether a company exists.
export function companyLinks(company) {
  const q = encodeURIComponent(`"${company.replace(/\s*\(.*?\)/g, "").trim()}"`);
  return [["Google", `https://www.google.com/search?q=${q}`], ["LinkedIn company", `https://www.linkedin.com/search/results/companies/?keywords=${q}`], ["Old job posts", `https://www.google.com/search?q=${q}+(careers+OR+hiring+OR+%22tuy%E1%BB%83n+d%E1%BB%A5ng%22)`]];
}
