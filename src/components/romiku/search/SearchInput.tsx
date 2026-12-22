import { Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function SearchInput({
  value,
  onChange,
  onSubmit,
  onClear,
  busy = false,
  label = "搜索业务记录",
  placeholder = "搜索单号、客户、联系方式、SKU、产品或备注",
  autoSubmitMs,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: (value: string) => void;
  onClear?: () => void;
  busy?: boolean;
  label?: string;
  placeholder?: string;
  /** Search while typing: submit after the input has been idle this long. */
  autoSubmitMs?: number;
}) {
  const inputId = useId();
  const field = useRef<HTMLInputElement>(null);
  const [hasQuery, setHasQuery] = useState(!!value.trim());
  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  const lastSubmitted = useRef(value.trim());
  useEffect(() => {
    if (!autoSubmitMs) return;
    const next = value.trim();
    if (next === lastSubmitted.current) return;
    const timer = setTimeout(() => {
      lastSubmitted.current = next;
      setHasQuery(!!next);
      submitRef.current?.(next);
    }, autoSubmitMs);
    return () => clearTimeout(timer);
  }, [value, autoSubmitMs]);
  const submit = (next: string) => {
    lastSubmitted.current = next;
    setHasQuery(!!next);
    onSubmit?.(next);
  };
  return (
    <div className="ds-search-input flex min-w-0 flex-wrap items-end gap-2">
      <div className="ds-search-field">
        <label htmlFor={inputId}>{label}</label>
        <div className="ds-search-box">
          <Search aria-hidden size={16} />
          <input
            id={inputId}
            ref={field}
            type="search"
            className="w-full min-w-0 rounded border p-2 sm:w-[34rem] sm:max-w-full"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.nativeEvent.isComposing ||
                event.keyCode === 229
              )
                return;
              event.preventDefault();
              submit(value.trim());
            }}
            placeholder={placeholder}
          />
          {onClear && onSubmit && (value || hasQuery) && (
            <button
              type="button"
              aria-label="清空"
              title="清空"
              onClick={() => {
                lastSubmitted.current = "";
                setHasQuery(false);
                onClear();
                field.current?.focus();
              }}
            >
              <X aria-hidden size={15} />
            </button>
          )}
        </div>
      </div>
      {onSubmit && onClear && (
        <Button type="button" onClick={() => submit(value.trim())}>
          {busy ? "搜索中…" : "搜索"}
        </Button>
      )}
    </div>
  );
}
