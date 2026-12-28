import { useDataProvider, type RaRecord } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { statement } from "./archive";
import { LinkedArchive } from "./ArchiveDetail";
import { snapshot } from "./follow";
import { analyze } from "./signal";
import { Intelligence } from "./Intelligence";
import { Unlinked } from "./Unlinked";
import { readRelated } from "../workflow";
import { canArchive } from "../../customers/orderEligibility";

// Keep the historical source value intact in saved snapshots.
function sourceLabel(origin: string) {
  return origin === "AI 自主开发" ? "AI 找客户" : origin;
}
export function Summary({
  record,
  open,
}: {
  record: RaRecord;
  open?: () => void;
}) {
  const info = snapshot(record);
  if (!info) return null;
  const s = analyze(info.person, info.product);
  const a = info.person.archive;
  const content = a ? (
    <>
      <span className="block text-primary">
        {sourceLabel(info.origin)} · {a.tax}
      </span>
      {statement(a)}
      {a.latest && <span className="block">最近申报 {a.latest}</span>}
    </>
  ) : (
    <>
      <span className="flex flex-wrap gap-1 items-center">
        <span className="text-xs">{sourceLabel(info.origin)} · 模拟</span>
        {s && (
          <strong className="rounded-md bg-emerald-50 text-emerald-800 px-1.5 py-0.5">
            {s.priority} {s.score}
          </strong>
        )}
      </span>
      {s ? (
        <span className="block">
          进口 {s.buyer.count} 笔 · 中国 {s.china.length} 笔<br />
          最近进口 {s.buyer.last}
        </span>
      ) : (
        <span>进口情况待核实</span>
      )}
    </>
  );
  return open ? (
    <button
      className="text-left text-xs text-muted-foreground leading-5 hover:text-primary"
      onClick={open}
      aria-label={"查看采购情报 " + record.name}
    >
      {content}
    </button>
  ) : (
    <div className="text-xs text-muted-foreground leading-5">{content}</div>
  );
}
export default function LinkedTrade({ record }: { record: RaRecord }) {
  const info = snapshot(record);
  if (!info) return <Unlinked />;
  if (info.person.archive)
    return <LinkedArchive profile={info.person.archive} />;
  return (
    <>
      <p className="text-xs text-muted-foreground mb-3">
        {sourceLabel(info.origin)} · 模拟数据 · {info.product || "全部品类"}
      </p>
      <Intelligence
        person={info.person}
        signal={analyze(info.person, info.product)}
      />
    </>
  );
}
export function CustomerTrade({ record }: { record: RaRecord }) {
  const provider = useDataProvider();
  const query = useQuery({
    queryKey: ["preview-order-sources", record.id],
    queryFn: async () => {
      const orders = await readRelated(
        provider,
        "romiku_orders",
        { formal_customer_id: record.id },
        {
          columns: [
            "id",
            "formal_customer_id",
            "status",
            "outbound_company_id",
            "voided_at",
          ],
          perPage: 100,
        },
      );
      const valid = orders.filter(
        (o) => o.formal_customer_id === record.id && canArchive(o),
      );
      if (!valid.length) return [];
      const ids = [
        ...new Set(valid.map((o) => o.outbound_company_id).filter(Boolean)),
      ];
      if (!ids.length && record.source_outbound_company_id)
        ids.push(record.source_outbound_company_id);
      return ids.length
        ? (await provider.getMany("romiku_outbound_companies", { ids })).data
        : [];
    },
  });
  if (query.isPending) return <p>正在核对订单来源…</p>;
  if (query.error) return <p role="alert">订单来源暂时无法核实。</p>;
  if (!query.data.length) return <Unlinked />;
  return (
    <>
      {query.data.map((row) => (
        <section key={row.id}>
          <Link
            className="text-primary"
            to={"/outbound-development?record=" + row.id}
          >
            {row.name} · 查看开发历史
          </Link>
          <LinkedTrade record={row} />
        </section>
      ))}
    </>
  );
}
