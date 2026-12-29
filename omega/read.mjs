// Reads a CV or job description from disk: PDF, Word (.docx) or text. Same line rules as the web page.
import { readFile as load, stat } from "node:fs/promises"; import { extname, basename } from "node:path";
import { linesOf, tidy } from "../app/files.js";
export const TYPES = [".pdf", ".docx", ".txt", ".md"];
const plain = (html) => html.replace(/<li[^>]*>/g, "- ").replace(/<br[^>]*>|<\/(?:p|li|h[1-6]|tr)>/g, "\n").replace(/<[^>]+>/g, "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
// Words a person cannot see on the page: hidden, white or under 3 points. They are kept away from the model and reported.
async function word(data, hidden) {
  const { default: JSZip } = await import("jszip"), { default: mammoth } = await import("mammoth"), zip = await JSZip.loadAsync(data), path = "word/document.xml";
  const xml = (await zip.file(path).async("string")).replace(/<w:r[ >](?:(?!<\/w:r>)[\s\S])*<\/w:r>/g, (run) => {
    const look = (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [""])[0], size = +(look.match(/<w:sz w:val="(\d+)"/) || [])[1];
    if (!/<w:vanish\s*\/>|<w:color [^>]*w:val="FFFFFF"/i.test(look) && !(size && size < 6)) return run;
    const words = plain(run).trim(); if (words) hidden.push(words); return "";
  });
  zip.file(path, xml); return plain((await mammoth.convertToHtml({ buffer: await zip.generateAsync({ type: "nodebuffer" }) })).value);
}
async function pdf(data, hidden) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(data), isEvalSupported: false, verbosity: 0 }).promise, pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 15); i++) {
    const items = (await (await doc.getPage(i)).getTextContent()).items, tiny = (x) => x.str?.trim() && x.height > 0 && x.height < 3;
    hidden.push(...items.filter(tiny).map((x) => x.str)); pages.push(linesOf(items.filter((x) => !tiny(x))));
  }
  return pages.join("\n");
}
export async function readDoc(path) {
  const type = extname(path).toLowerCase(), name = basename(path);
  if (!TYPES.includes(type)) throw new Error(`${name}: use a PDF, Word (.docx) or text file`);
  if ((await stat(path)).size > 10 * 1024 * 1024) throw new Error(`${name}: over 10 MB`);
  const data = await load(path), hidden = []; let text;
  try { text = type === ".pdf" ? await pdf(data, hidden) : type === ".docx" ? await word(data, hidden) : data.toString("utf8"); }
  catch { throw new Error(`${name}: could not be read`); }
  text = tidy(text);
  if (text.length < 80) throw new Error(`${name}: no readable text. It may be a scan or a photo`);
  return { text, hidden };
}
