// Reads a CV or job description from disk: PDF, Word (.docx) or text. Same line rules as the web page.
import { readFile as load, stat } from "node:fs/promises"; import { extname, basename } from "node:path";
import { linesOf, tidy } from "../app/files.js";
export const TYPES = [".pdf", ".docx", ".txt", ".md"];
const plain = (html) => html.replace(/<li[^>]*>/g, "- ").replace(/<br[^>]*>|<\/(?:p|li|h[1-6]|tr)>/g, "\n").replace(/<[^>]+>/g, "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
async function pdf(data) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(data), isEvalSupported: false, verbosity: 0 }).promise, pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 15); i++) pages.push(linesOf((await (await doc.getPage(i)).getTextContent()).items));
  return pages.join("\n");
}
export async function readDoc(path) {
  const type = extname(path).toLowerCase(), name = basename(path);
  if (!TYPES.includes(type)) throw new Error(`${name}: use a PDF, Word (.docx) or text file`);
  if ((await stat(path)).size > 10 * 1024 * 1024) throw new Error(`${name}: over 10 MB`);
  const data = await load(path); let text;
  try { text = type === ".pdf" ? await pdf(data) : type === ".docx" ? plain((await (await import("mammoth")).default.convertToHtml({ buffer: data })).value) : data.toString("utf8"); }
  catch { throw new Error(`${name}: could not be read`); }
  text = tidy(text);
  if (text.length < 80) throw new Error(`${name}: no readable text. It may be a scan or a photo`);
  return text;
}
