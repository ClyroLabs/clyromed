// Browser-only privacy step: OCR each page, black out personal data (CPF, CNPJ, RG, e-mail,
// phone, card) and return redacted PNG pages. Only these pages are sent to the AI; the
// original stays in private storage. Heavy libs are lazy-loaded on demand.
import { findPiiSpans } from "./guardrails";

export const MAX_REDACT_PAGES = 6;

export type PiiHit = { kind: string; value: string; page: number };
export type RedactionResult = { pages: Blob[]; pii: PiiHit[]; totalPages: number; truncated: boolean };

async function pdfToCanvases(file: File): Promise<{ canvases: HTMLCanvasElement[]; total: number }> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const canvases: HTMLCanvasElement[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, MAX_REDACT_PAGES); i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport } as any).promise;
    canvases.push(canvas);
  }
  return { canvases, total: doc.numPages };
}

async function imageToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0);
  return canvas;
}

export async function redactDocument(file: File, onProgress?: (msg: string) => void): Promise<RedactionResult> {
  onProgress?.("Preparando páginas…");
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const { canvases, total } = isPdf ? await pdfToCanvases(file) : { canvases: [await imageToCanvas(file)], total: 1 };

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("por");
  const pii: PiiHit[] = [];
  const pages: Blob[] = [];
  try {
    for (let p = 0; p < canvases.length; p++) {
      onProgress?.(`Protegendo dados pessoais — página ${p + 1} de ${canvases.length}…`);
      const canvas = canvases[p]!;
      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#000";
      for (const block of data.blocks ?? []) for (const para of block.paragraphs) for (const line of para.lines) {
        // Rebuild the line text keeping each word's char range, then map PII spans back to word boxes.
        let text = "";
        const ranges = line.words.map((w) => {
          if (text) text += " ";
          const start = text.length;
          text += w.text;
          return { start, end: text.length, bbox: w.bbox };
        });
        for (const span of findPiiSpans(text)) {
          pii.push({ kind: span.kind, value: span.value, page: p + 1 });
          for (const r of ranges) if (r.start < span.end && r.end > span.start) {
            const pad = 3;
            ctx.fillRect(r.bbox.x0 - pad, r.bbox.y0 - pad, r.bbox.x1 - r.bbox.x0 + pad * 2, r.bbox.y1 - r.bbox.y0 + pad * 2);
          }
        }
      }
      pages.push(await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png")));
    }
  } finally {
    await worker.terminate();
  }
  return { pages, pii, totalPages: total, truncated: total > canvases.length };
}

export function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}
