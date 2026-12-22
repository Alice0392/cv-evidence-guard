// Reads a CV or job description on the device. The file itself is never uploaded.
export const tidy = (t) => String(t).replace(/\r/g, "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
export function linesOf(items) { // pdf.js text pieces to lines, by position
  let out = "", y = null, h = 10, end = 0;
  for (const it of items) {
    if (!("str" in it)) continue;
    const ny = it.transform[5], nh = it.height || h, x = it.transform[4];
    if (y !== null && Math.abs(ny - y) > nh * 0.5) out += Math.abs(ny - y) > nh * 2.2 ? "\n\n" : "\n";
    else if (y !== null && it.str && x - end > nh * 0.15 && !/\s$/.test(out)) out += " ";
    out += it.str; if (it.str.trim()) { y = ny; h = nh; } end = x + (it.width || 0);
  }
  return out;
}
async function pdfText(file) {
  const pdf = await import(new URL("vendor/pdf.min.mjs", document.baseURI)); pdf.GlobalWorkerOptions.workerSrc = new URL("vendor/pdf.worker.min.mjs", document.baseURI).href;
  const doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise, pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 15); i++) pages.push(linesOf((await (await doc.getPage(i)).getTextContent()).items));
  return pages.join("\n");
}
async function wordText(file) {
  if (!window.mammoth) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "vendor/mammoth.browser.min.js"; s.onload = ok; s.onerror = () => no(new Error("The Word reader did not load. Check your connection and try again.")); document.head.append(s); });
  const { value } = await window.mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const doc = new DOMParser().parseFromString(value, "text/html"); // inert: used only to read text
  return [...doc.querySelectorAll("p,li,h1,h2,h3,h4,h5,h6")].filter((n) => !n.querySelector("p,li")).map((n) => { n.querySelectorAll("br").forEach((b) => b.replaceWith("\n")); return (n.tagName === "LI" ? "- " : "") + n.textContent; }).join("\n");
}
export async function readFile(file) {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (file.size > 10 * 1024 * 1024) throw new Error("This file is over 10 MB. Use a smaller one or paste the text.");
  let text;
  if (ext === "pdf") { try { text = await pdfText(file); } catch (e) { throw new Error(e?.name === "PasswordException" ? "This PDF has a password. Remove it or paste the text." : "This PDF could not be read. Paste the text instead."); } }
  else if (ext === "docx") { try { text = await wordText(file); } catch (e) { throw new Error(/did not load/.test(e.message) ? e.message : "This Word file could not be read. Paste the text instead."); } }
  else if (ext === "txt" || ext === "md") text = await file.text();
  else throw new Error(ext === "doc" ? "Old Word files (.doc) are not supported. Save it as .docx or PDF." : "Use a PDF, Word (.docx) or text file.");
  text = tidy(text);
  if (text.length < 80) throw new Error("No readable text was found. The file may be a scan or a photo. Paste the text instead.");
  return text;
}
