import { Link } from "react-router";
import { useDataProvider, type RaRecord } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { readRelated } from "../outbound/workflow";

export function CustomerHistory({ record }: { record: RaRecord }) {
  const provider = useDataProvider();
  const {
    data = [],
    isPending,
    error,
  } = useQuery({
    queryKey: ["romiku-inquiry-history", record.id],
    queryFn: () =>
      readRelated(provider, "romiku_website_inquiries", {
        formal_customer_id: record.id,
      }),
  });
  const linked = data.filter(
    (row) => String(row.formal_customer_id) === String(record.id),
  );
  return (
    <div className="space-y-4">
      {record.source_outbound_company_id && (
        <Link
          className="block underline"
          to={`/outbound-development?record=${encodeURIComponent(record.source_outbound_company_id)}`}
        >
          打开来源外贸开发公司
        </Link>
      )}
      {isPending && <p>正在加载来源历史…</p>}
      {error && <p role="alert">无法加载来源历史。</p>}
      {linked.length > 0 && (
        <ul className="space-y-2 text-sm text-muted-foreground">
          {linked.map((row) => (
            <li key={row.id}>
              {[row.document_number || "历史来源", row.customer_name]
                .filter(Boolean)
                .join(" · ")}
            </li>
          ))}
        </ul>
      )}
      {!isPending &&
        !error &&
        !linked.length &&
        !record.source_outbound_company_id && (
          <p className="text-sm text-muted-foreground">暂无来源记录。</p>
        )}
    </div>
  );
}
