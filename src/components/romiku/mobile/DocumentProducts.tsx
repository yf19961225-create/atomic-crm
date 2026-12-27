import {
  Children,
  Fragment,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type KeyboardEventHandler,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  ArrowUp,
  Pencil,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProductSnapshotImage } from "../products/ProductSnapshotImage";
import "./document-products.css";

export type DocumentLine = {
  id: string;
  sku: string;
  name: unknown;
  image: unknown;
  caption: string;
  value: string;
  fields: [string, unknown][];
  warning?: string;
  secondary?: string;
};

type FieldProps = {
  children: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
};
// Keep each original control, including its parsing, validation and onBlur.
// Fragments can group multiple cells, e.g. the two exchange-rate prices.
function cells(children: ReactNode): ReactElement<FieldProps>[] {
  return Children.toArray(children).flatMap((child) =>
    !isValidElement<FieldProps>(child)
      ? []
      : child.type === Fragment
        ? cells(child.props.children)
        : [child],
  );
}
export function PhoneFields({
  row,
  labels,
  skip = [],
}: {
  row: ReactElement<FieldProps>;
  labels: string[];
  skip?: string[];
}) {
  return (
    <div className="dp-fields" onKeyDown={row.props.onKeyDown}>
      {cells(row.props.children).map((cell, index) => {
        const label = labels[index];
        if (!label || skip.includes(label)) return null;
        return (
          <div
            key={label}
            className={
              /^(箱数|装箱数|Qty\/Ctn|总数量|单价.*|人民币单价|CBM|金额|总金额|[长宽高].*|Unit|Weight|Total .*)$/.test(
                label,
              )
                ? "dp-half"
                : ""
            }
            role="group"
            aria-label={label + "栏"}
          >
            <span>
              {{
                "Qty/Ctn": "每箱数量",
                Unit: "单位",
                Weight: "每箱重量 (kg)",
                "Total CBM": "总体积 (m³)",
                "Total Weight": "总重量 (kg)",
                "⋯": "操作",
              }[label] ?? label}
            </span>
            {cell.props.children}
          </div>
        );
      })}
    </div>
  );
}

function SheetViewport({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const sheet = ref.current?.parentElement;
    if (!viewport || !sheet) return;
    const sync = () => {
      sheet.style.bottom =
        Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height) +
        "px";
      sheet.style.maxHeight = Math.max(160, viewport.height - 18) + "px";
      if (sheet.contains(document.activeElement))
        document.activeElement?.scrollIntoView({ block: "nearest" });
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, []);
  return (
    <div ref={ref} className="dp-body">
      {children}
    </div>
  );
}

export function PhoneProducts({
  lines,
  active,
  select,
  editor,
  summary,
  settings,
  more,
  save,
  move,
}: {
  lines: DocumentLine[];
  active: string | null;
  select: (id: string | null) => void;
  editor?: (index: number) => ReactNode;
  summary?: ReactNode;
  settings?: ReactNode;
  more?: (index: number) => ReactNode;
  save?: { run: () => void; disabled: boolean };
  move?: (from: number, to: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [photo, setPhoto] = useState<DocumentLine | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLButtonElement | null>(null);
  const cards = useRef(new Map<string, HTMLButtonElement>());
  useLayoutEffect(() => {
    if (active) previous.current = cards.current.get(active) ?? null;
  }, [active]);
  const term = query.trim().toLowerCase();
  const matches = lines
    .map((item, index) => ({ item, index }))
    .filter(
      ({ item }) =>
        lines.length <= 1 ||
        !term ||
        [
          item.sku,
          item.name,
          ...item.fields
            .filter(([key]) => key === "客户货号")
            .map(([, v]) => v),
        ].some((v) =>
          String(v ?? "")
            .toLowerCase()
            .includes(term),
        ),
    );
  const index = lines.findIndex((item) => item.id === active);
  const current = lines[index];
  const selected = matches.findIndex((m) => m.index === index);
  const neighbor = (offset: number) =>
    term && selected >= 0
      ? matches[selected + offset]?.item
      : lines[index + offset];
  const close = () => {
    if (term && selected === -1) setQuery("");
    select(null);
  };
  const image = (item: DocumentLine) => (
    <ProductSnapshotImage
      itemId={item.id}
      sku={item.sku}
      imageUrl={item.image}
      sizeClassName="dp-picture"
    />
  );
  return (
    <div className="dp-list" ref={top}>
      {summary && <div className="dp-summary">{summary}</div>}
      {settings && (
        <details className="dp-settings">
          <summary>
            显示设置
            <ChevronDown size={16} />
          </summary>
          {settings}
        </details>
      )}
      <div className="dp-toolbar">
        <strong>
          产品明细{" "}
          <em>
            {term ? matches.length + "/" : ""}
            {lines.length}
          </em>
        </strong>
        {lines.length > 1 && (
          <div className="dp-search">
            <Search size={15} />
            <input
              aria-label="查找本单产品"
              placeholder="货号 / 品名"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="清空查找"
                onClick={() => setQuery("")}
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
      </div>
      {!matches.length && (
        <p className="dp-empty">{term ? "没有匹配的产品" : "暂无产品"}</p>
      )}
      {matches.map(({ item, index: i }) => {
        const open = expanded === item.id;
        const details = item.fields.filter(
          ([, v]) => v !== null && v !== undefined && v !== "",
        );
        return (
          <article key={item.id} className="dp-card">
            <div className="dp-row">
              <button
                type="button"
                className="dp-photo"
                aria-label={"放大图片 " + item.sku}
                onClick={() => setPhoto(item)}
              >
                {image(item)}
              </button>
              <button
                className="dp-info"
                ref={(node) => {
                  if (node) cards.current.set(item.id, node);
                  else cards.current.delete(item.id);
                }}
                type="button"
                aria-label={
                  (editor ? "编辑明细 " : open ? "收起明细 " : "展开明细 ") +
                  item.sku
                }
                aria-expanded={editor ? undefined : open}
                onClick={() => {
                  if (editor) {
                    select(item.id);
                  } else setExpanded(open ? null : item.id);
                }}
              >
                <span className="dp-identity">
                  <small>{i + 1}</small>
                  <strong>{item.sku || "未填货号"}</strong>
                  {editor ? (
                    <Pencil size={15} />
                  ) : (
                    <ChevronDown size={17} className={open ? "dp-flip" : ""} />
                  )}
                </span>
                <span className="dp-name">
                  {String(item.name || "未填品名")}
                </span>
                {item.secondary && (
                  <span className="dp-note">{item.secondary}</span>
                )}
                <span className="dp-figures">
                  <span>{item.caption}</span>
                  <b>{item.value}</b>
                </span>
              </button>
            </div>
            {item.warning && <p className="dp-warning">{item.warning}</p>}
            {editor && (
              <button
                type="button"
                className="dp-expand"
                onClick={() => setExpanded(open ? null : item.id)}
                aria-expanded={open}
              >
                {open ? "收起" : "查看"}明细
                <ChevronDown size={14} className={open ? "dp-flip" : ""} />
              </button>
            )}
            {open && (
              <div className="dp-details">
                <dl>
                  {details.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{String(value)}</dd>
                    </div>
                  ))}
                </dl>
                {more?.(i)}
              </div>
            )}
          </article>
        );
      })}
      {matches.length > 5 && (
        <button
          className="dp-top"
          type="button"
          onClick={() => top.current?.scrollIntoView({ block: "start" })}
        >
          <ArrowUp size={16} />
          回到明细顶部
        </button>
      )}
      <Dialog
        open={!!photo}
        onOpenChange={(open) => {
          if (!open) setPhoto(null);
        }}
      >
        {photo && (
          <DialogContent className="dp-light">
            <DialogTitle>{photo.sku}</DialogTitle>
            <DialogDescription>
              {String(photo.name ?? "产品图片")}
            </DialogDescription>
            {image(photo)}
          </DialogContent>
        )}
      </Dialog>
      <Dialog
        open={!!current && !!editor}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        {current && editor && (
          <DialogContent
            className="dp-sheet"
            onOpenAutoFocus={(e) => e.preventDefault()}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (
                previous.current?.isConnected &&
                !document.querySelector('[role="dialog"]:not(.dp-sheet)')
              ) {
                previous.current.focus({ preventScroll: true });
                previous.current.scrollIntoView({ block: "nearest" });
              }
              previous.current = null;
            }}
          >
            <header>
              <DialogTitle>
                {current.sku || "编辑产品"}{" "}
                <small>
                  {index + 1} / {lines.length}
                </small>
              </DialogTitle>
              <DialogDescription>
                {current.caption} <strong>{current.value}</strong>
              </DialogDescription>
            </header>
            <SheetViewport key={current.id}>
              {editor(index)}
              {move && lines.length > 1 && (
                <div className="dp-move">
                  <button
                    type="button"
                    disabled={!index}
                    onClick={() => move(index, index - 1)}
                  >
                    上移一行
                  </button>
                  <button
                    type="button"
                    disabled={index === lines.length - 1}
                    onClick={() => move(index, index + 1)}
                  >
                    下移一行
                  </button>
                </div>
              )}
            </SheetViewport>
            <footer>
              <button
                type="button"
                disabled={!neighbor(-1)}
                aria-label="上一项"
                onClick={() => select(neighbor(-1).id)}
              >
                <ChevronLeft size={19} />
              </button>
              <button
                type="button"
                disabled={!neighbor(1)}
                aria-label="下一项"
                onClick={() => select(neighbor(1).id)}
              >
                <ChevronRight size={19} />
              </button>
              <button type="button" aria-label="完成编辑" onClick={close}>
                完成
              </button>
              {save && (
                <button
                  type="button"
                  className="dp-save"
                  disabled={save.disabled}
                  onClick={() => {
                    close();
                    save.run();
                  }}
                >
                  保存整单
                </button>
              )}
            </footer>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
