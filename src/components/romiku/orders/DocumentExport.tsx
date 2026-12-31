import { Button } from "@/components/ui/button";
import type { ExportFormat } from "./documentDownload";
export function DocumentExportButtons({
  disabled,
  exporting,
  onExport,
  prefix = "",
}: {
  disabled: boolean;
  exporting: ExportFormat | null;
  onExport: (format: ExportFormat) => void;
  prefix?: string;
}) {
  return (
    <>
      {(["xlsx", "pdf"] as const).map((format) => (
        <Button
          key={format}
          type="button"
          variant="outline"
          disabled={disabled || !!exporting}
          onClick={() => onExport(format)}
        >
          {exporting === format
            ? "生成中…"
            : "导出 " + (format === "xlsx" ? prefix + "XLSX" : "PDF")}
        </Button>
      ))}
    </>
  );
}
