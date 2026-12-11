import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pdfDirectory = dirname(require.resolve("pdfjs-dist/package.json"));

type Page = { page: number; text: string };
export type Chunk = { page: number; content: string };

export async function extract(name: string, bytes: Buffer): Promise<{ chunks: Chunk[]; pages: number }> {
  let pages: Page[];
  if (/\.txt$/i.test(name)) {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\0")) throw new Error("Upload a UTF-8 text file.");
    pages = [{ page: 1, text }];
  } else if (/\.pdf$/i.test(name) && bytes.subarray(0, 5).toString() === "%PDF-") {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({
      data: Uint8Array.from(bytes),
      useSystemFonts: false,
      standardFontDataUrl: join(pdfDirectory, "standard_fonts") + "/",
      cMapUrl: join(pdfDirectory, "cmaps") + "/",
    });
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 250) throw new Error("PDFs can contain up to 250 pages.");
      pages = [];
      let length = 0;
      for (let page = 1; page <= pdf.numPages; page++) {
        const pdfPage = await pdf.getPage(page);
        const { items } = await pdfPage.getTextContent();
        const rows: { y: number; cells: { x: number; right: number; text: string }[] }[] = [];
        const lineIndex = new Map<number, typeof rows[number]>();
        for (const item of items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const [, , , , x, y] = item.transform;
          const coordinate = Math.round(y);
          let row = lineIndex.get(coordinate) ?? lineIndex.get(coordinate - 1) ?? lineIndex.get(coordinate + 1);
          if (!row) {
            row = { y, cells: [] };
            rows.push(row);
            lineIndex.set(coordinate, row);
          }
          row.cells.push({ x, right: x + item.width, text: item.str });
        }
        const text = rows.sort((a, b) => b.y - a.y).map(({ cells }) =>
          cells.sort((a, b) => a.x - b.x).reduce((result, cell, i) => {
            const separator = i === 0 ? "" : cell.x - cells[i - 1].right > 14 ? " | " : " ";
            return result + separator + cell.text.trim();
          }, "")
        ).join("\n");
        length += text.length;
        if (length > 600_000) throw new Error("The document contains too much text.");
        pages.push({ page, text });
        pdfPage.cleanup();
      }
    } finally {
      await task.destroy();
    }
  } else {
    throw new Error("Upload a valid PDF or UTF-8 text file.");
  }
  const chunks = pages.flatMap(({ page, text }) => {
    const lines = text.trim().split(/\n+/).flatMap(line => line.match(/.{1,1000}/gu) ?? []);
    const parts: Chunk[] = [];
    let content = "";
    for (const line of lines) {
      if (content.length + line.length > 1200 && content) {
        parts.push({ page, content: content.trim() });
        const lastLine = content.trim().split("\n").at(-1) ?? "";
        content = lastLine.length <= 160 && lastLine.length + line.length + 1 <= 1200
          ? lastLine + "\n" : "";
      }
      content += line + "\n";
    }
    if (content.trim()) parts.push({ page, content: content.trim() });
    return parts;
  });
  if (!chunks.length) throw new Error("No selectable text was found. Scanned PDFs need OCR before upload.");
  if (chunks.length > 1000) throw new Error("This document exceeds the indexing limit.");
  return { chunks, pages: pages.length };
}
