import type { DocumentKind } from "./orderPdfRenderer";

export type ExportFormat = "xlsx" | "pdf";

export async function downloadDocument(
  xlsx: ArrayBuffer,
  kind: DocumentKind,
  format: ExportFormat,
  filename: string,
) {
  const pdf = format === "pdf";
  const data = pdf
    ? await (await import("./orderPdfRenderer")).documentXlsxToPdf(xlsx, kind)
    : xlsx;
  const type = pdf
    ? "application/pdf"
    : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = pdf ? filename.replace(/(?:\.pdf)?\.xlsx$/i, ".pdf") : filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
