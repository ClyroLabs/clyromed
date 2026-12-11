import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";

export async function downloadPermitPdf(permit: { code: string; kind: string; hash: string; issued_at: string; data: any }, tenantName: string) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const ink = rgb(0.1, 0.18, 0.24);
  const url = `${window.location.origin}/validar/${permit.code}`;
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 300 });
  const qrImg = await doc.embedPng(qr);

  page.drawRectangle({ x: 0, y: 772, width: 595, height: 70, color: ink });
  page.drawText(tenantName, { x: 40, y: 810, size: 11, font, color: rgb(1, 1, 1) });
  page.drawText(permit.kind.toUpperCase(), { x: 40, y: 788, size: 18, font: bold, color: rgb(1, 1, 1) });

  const d = permit.data ?? {};
  const rows: [string, string][] = [
    ["Código", permit.code],
    ["Processo", d.processo ?? ""],
    ["Objeto", d.titulo ?? ""],
    ["Endereço", d.endereco ?? ""],
    ["Requerente", d.requerente ?? ""],
    ["Zona", d.zona ?? ""],
    ["Área construída", d.dados?.area_construida ? `${d.dados.area_construida} m²` : ""],
    ["Emitido em", new Date(permit.issued_at).toLocaleString("pt-BR")],
  ];
  let y = 730;
  for (const [k, v] of rows) {
    page.drawText(k, { x: 40, y, size: 9, font, color: rgb(0.4, 0.45, 0.5) });
    page.drawText(String(v || "—").slice(0, 70), { x: 150, y, size: 11, font: bold, color: ink });
    y -= 26;
  }
  page.drawText(
    "Certificamos que o projeto atende aos parâmetros urbanísticos vigentes, conforme análise técnica registrada na trilha de auditoria do processo.".slice(0, 200),
    { x: 40, y: y - 10, size: 9, font, color: ink, maxWidth: 515, lineHeight: 13 },
  );
  page.drawImage(qrImg, { x: 40, y: 90, width: 120, height: 120 });
  page.drawText("Valide a autenticidade:", { x: 175, y: 190, size: 9, font, color: rgb(0.4, 0.45, 0.5) });
  page.drawText(url, { x: 175, y: 175, size: 9, font: bold, color: ink });
  page.drawText("SHA-256", { x: 175, y: 150, size: 8, font, color: rgb(0.4, 0.45, 0.5) });
  page.drawText(permit.hash.slice(0, 32), { x: 175, y: 138, size: 8, font: mono, color: ink });
  page.drawText(permit.hash.slice(32), { x: 175, y: 127, size: 8, font: mono, color: ink });

  const bytes = await doc.save();
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${permit.code}.pdf`;
  a.click();
  URL.revokeObjectURL(a.href);
}
