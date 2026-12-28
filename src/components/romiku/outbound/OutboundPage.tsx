import "./previewTabs.css";
import { lazy, Suspense } from "react";
import { List, Columns3, Sparkles, Ship } from "lucide-react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { OutboundBoard } from "./OutboundBoard.tsx";
import { WorkflowPage, type WorkflowConfig } from "./WorkflowPage";
import { ownerField } from "./WorkflowFields";
import { RelatedRecords } from "./RelatedRecords";
import { outboundStatuses } from "./workflow";

const WydPreview =
  import.meta.env.VITE_DEPLOYMENT_ENV === "production" ||
  import.meta.env.VITE_DEPLOYMENT_ENV === "preview"
    ? lazy(() => import("./intel/LiveProspects"))
    : null;

const CustomsPreview = WydPreview;

const config: WorkflowConfig = {
  kind: "outbound",
  title: "外贸开发",
  createLabel: "新建外贸开发公司",
  statuses: outboundStatuses,
  fields: [
    { key: "name", label: "公司名称", required: true },
    { key: "brand_name", label: "品牌／商业名称" },
    { key: "registration_number", label: "注册号／RUC／NIT" },
    { key: "country", label: "国家／地区" },
    { key: "city", label: "城市" },
    { key: "address", label: "地址" },
    { key: "customer_type", label: "公司类型" },
    { key: "website", label: "网站", type: "url" },
    { key: "grade", label: "价值等级", options: ["A", "B", "C", "D"] },
    {
      key: "status",
      label: "状态",
      options: outboundStatuses,
      required: true,
    },
    ownerField,
    {
      key: "purchasing_categories",
      label: "采购品类（以逗号分隔）",
    },
    { key: "notes", label: "备注", type: "textarea" },
  ],
  extraTabs: [
    {
      title: "调研",
      fields: [
        {
          key: "business_intelligence.operations",
          label: "成立／运营情况",
        },
        {
          key: "business_intelligence.purchasing_scale",
          label: "采购规模／频率",
        },
        {
          key: "business_intelligence.previous_suppliers",
          label: "历史供应商",
        },
        {
          key: "business_intelligence.china_suppliers",
          label: "中国供应商／采购公司",
        },
        {
          key: "business_intelligence.recent_imports",
          label: "近期进口信息",
          type: "textarea",
        },
        {
          key: "business_intelligence.entry_angle",
          label: "ROMIKU 优势／切入角度",
          type: "textarea",
        },
        ...["instagram", "facebook", "tiktok", "linkedin", "other"].map(
          (key) => ({
            key: `social_urls.${key}`,
            label: `${key === "other" ? "其他" : key} 链接`,
            type: "url" as const,
          }),
        ),
      ],
    },
    {
      title: "来源",
      render: (record) => (
        <RelatedRecords
          resource="romiku_source_urls"
          parentKey="outbound_company_id"
          parentId={record.id}
          noun="来源链接"
          defaults={{ source_type: "website" }}
          fields={[
            {
              key: "source_type",
              label: "来源类型",
              required: true,
              options: [
                "website",
                "social",
                "customs",
                "directory",
                "exhibition",
                "other",
              ],
            },
            { key: "url", label: "来源链接", type: "url", required: true },
            { key: "label", label: "来源名称" },
            { key: "notes", label: "来源备注", type: "textarea" },
          ]}
        />
      ),
    },
  ],
};
export function OutboundPage() {
  const [params, setParams] = useSearchParams();
  const board = params.get("view") === "board";
  const ai = Boolean(
    WydPreview && params.get("view") === "ai" && !params.has("record"),
  );
  const customs = Boolean(
    CustomsPreview && params.get("view") === "customs" && !params.has("record"),
  );
  const toggle = (next: "board" | "ai" | "customs" | null) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        if (CustomsPreview) copy.delete("intel");
        if (next) copy.set("view", next);
        else copy.delete("view");
        return copy;
      },
      { replace: true },
    );
  const switcher = (
    <div
      role="tablist"
      aria-label="外贸开发视图"
      className={
        CustomsPreview
          ? "flex flex-wrap gap-2 outbound-preview-tabs"
          : "flex flex-wrap gap-2"
      }
    >
      {WydPreview && (
        <Button
          role="tab"
          aria-selected={ai}
          variant={ai ? "default" : "outline"}
          onClick={() => toggle("ai")}
        >
          <Sparkles aria-hidden /> AI 找客户
        </Button>
      )}
      {CustomsPreview && (
        <Button
          role="tab"
          aria-selected={customs}
          variant={customs ? "default" : "outline"}
          onClick={() => toggle("customs")}
        >
          <Ship aria-hidden /> 海关数据
        </Button>
      )}
      <Button
        role="tab"
        aria-selected={!board && !ai && !customs}
        variant={board || ai || customs ? "outline" : "default"}
        onClick={() => toggle(null)}
      >
        <List aria-hidden />
        {WydPreview ? "开发客户库" : "列表"}
      </Button>
      <Button
        role="tab"
        aria-selected={board}
        variant={board ? "default" : "outline"}
        onClick={() => toggle("board")}
      >
        <Columns3 aria-hidden />
        {WydPreview ? "跟进看板" : "看板"}
      </Button>
    </div>
  );
  if (CustomsPreview && customs)
    return (
      <Suspense fallback={<p role="status">正在打开海关数据…</p>}>
        <CustomsPreview key="customs" customs switcher={switcher} />
      </Suspense>
    );
  if (WydPreview && ai)
    return (
      <Suspense fallback={<p role="status">正在打开开发任务…</p>}>
        <WydPreview switcher={switcher} />
      </Suspense>
    );
  if (!board) return <WorkflowPage config={config} viewSelector={switcher} />;
  return (
    <section className="ds-page space-y-4">
      <div className="ds-page-heading flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center flex-wrap gap-4">
          <h1 className="text-3xl font-semibold">外贸开发</h1>
          {switcher}
        </div>
      </div>
      <OutboundBoard />
    </section>
  );
}
