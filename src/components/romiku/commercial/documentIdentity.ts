/** Printed fields and business links keep formal numbers/UUIDs. */
export function documentTitle(
  record: Record<string, unknown>,
  fallback = "未编号单据",
): string {
  const name =
    typeof record.document_name === "string" ? record.document_name.trim() : "";
  return name || String(record.document_number || fallback);
}

function filenameStem(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .replace(/(?:\.xlsx)+$/i, "")
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, "-")
    .replace(/[. ]+$/, "")
    .trim();
}

export function documentXlsxFilename(
  record: Record<string, unknown>,
  fallback: string,
): string {
  const stem =
    filenameStem(record.document_name) ||
    filenameStem(record.document_number) ||
    fallback;
  return `${stem}.xlsx`;
}
