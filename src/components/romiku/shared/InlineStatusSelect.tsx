import {
  documentKindForResource,
  saveDocumentHeaderPatch,
} from "../commercial/atomicDocumentSave";
import { StatusAge } from "./StatusAge";
import { statusTone } from "./statusTone";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useDataProvider } from "ra-core";

export type InlineStatusChoice = { value: string; label: string };

export function InlineStatusSelect({
  resource,
  recordId,
  recordLabel,
  status,
  choices,
  label = "状态",
  onUpdated,
  formatError,
  statusChangedAt,
  showAge = false,
}: {
  resource: string;
  recordId: string;
  recordLabel?: string;
  status: string;
  choices: InlineStatusChoice[];
  label?: string;
  onUpdated?: (status: string) => void;
  formatError?: (error: unknown) => string;
  statusChangedAt?: string | null;
  showAge?: boolean;
}) {
  const provider = useDataProvider();
  const cache = useQueryClient();
  const [changedAt, setChangedAt] = useState(statusChangedAt);
  useEffect(() => setChangedAt(statusChangedAt), [statusChangedAt]);
  const [value, setValue] = useState(status);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(status), [status]);
  const change = async (next: string) => {
    if (next === value) return;
    const previous = value;
    setValue(next);
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const kind = documentKindForResource(resource);
      const result = kind
        ? {
            data: (
              await saveDocumentHeaderPatch(
                provider,
                kind,
                { id: recordId, status: previous },
                { status: next },
              )
            ).header,
          }
        : await provider.update(resource, {
            id: recordId,
            data: { status: next },
            previousData: { id: recordId, status: previous },
          });
      if (result.data.status_changed_at)
        setChangedAt(result.data.status_changed_at);
      await cache.invalidateQueries();
      onUpdated?.(next);
      setMessage("状态已保存。");
    } catch (error) {
      setValue(previous);
      setFailed(true);
      const problem = error as {
        code?: string;
        message?: string;
        body?: { code?: string; message?: string };
      };
      const capacity =
        resource === "romiku_production_orders" &&
        (problem?.body?.code || problem?.code) === "P4201";
      setMessage(
        capacity
          ? problem.body?.message ||
              problem.message ||
              "生产安排超过订单数量，请调整数量后重试。"
          : formatError?.(error) || "状态保存失败，已恢复原状态。",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <span
      className={
        showAge
          ? "inline-flex flex-col items-start gap-1"
          : "inline-flex items-center gap-2"
      }
    >
      <select
        aria-label={`${label} ${recordLabel || recordId}`}
        className="rounded border bg-background px-2 py-1"
        data-status-tone={statusTone(value)}
        value={value}
        disabled={busy}
        onChange={(event) => void change(event.target.value)}
      >
        {choices.map((choice) => (
          <option value={choice.value} key={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
      {showAge && <StatusAge changedAt={changedAt} />}
      {message && (
        <span
          role={failed ? "alert" : "status"}
          className={failed ? "max-w-md text-sm text-destructive" : "sr-only"}
        >
          {message}
        </span>
      )}
    </span>
  );
}
