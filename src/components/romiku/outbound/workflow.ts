import { statusOptions } from "../shared/workflowStatus";
import type { DataProvider, Identifier, RaRecord } from "ra-core";
import { normalizeUrl, normalizeUrlMap } from "../shared/urlNormalization";

export const outboundStatuses = statusOptions("outbound").map((x) => x.value);
export const inquiryStatuses = statusOptions("website_inquiry").map(
  (x) => x.value,
);
export const followupMethods = [
  "WhatsApp",
  "Email",
  "Phone",
  "Instagram",
  "Facebook",
  "LinkedIn",
  "Other",
];

export type Followup = RaRecord & {
  contacted_at: string;
  next_follow_up_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

const timestamp = (value?: string | null) => {
  const parsed = Date.parse(value || "");
  return Number.isNaN(parsed) ? 0 : parsed;
};

export function deriveFollowupState(
  followups: Followup[],
  status: string,
  now = new Date(),
) {
  const latest = [...followups].sort(
    (a, b) =>
      timestamp(b.contacted_at) - timestamp(a.contacted_at) ||
      timestamp(b.updated_at) - timestamp(a.updated_at) ||
      timestamp(b.created_at) - timestamp(a.created_at),
  )[0];
  const next = latest?.next_follow_up_at || null;
  return {
    last_contact_at: latest?.contacted_at || null,
    next_follow_up_at: next,
    follow_up_count: followups.length,
    overdue:
      !!next &&
      Date.parse(next) < now.getTime() &&
      !["paused", "invalid", "won"].includes(status),
  };
}

// Paginate explicitly: a company's history must not silently stop at page one.
export async function readRelated(
  provider: DataProvider,
  resource: string,
  filter: Record<string, unknown>,
  options?: { columns: string[]; perPage: number },
) {
  const perPage = options?.perPage ?? 100;
  const records: RaRecord[] = [];
  for (let page = 1; ; page++) {
    const result = await provider.getList(resource, {
      filter,
      pagination: { page, perPage },
      ...(options && { meta: { columns: options.columns } }),
      sort: { field: "id", order: "ASC" },
    });
    records.push(...result.data);
    if (
      result.data.length < perPage ||
      (result.total !== undefined && records.length >= result.total)
    )
      return records;
  }
}

export type WorkflowKind = "inquiry" | "outbound" | "customer";
export const workflowResources = {
  inquiry: "romiku_website_inquiries",
  outbound: "romiku_outbound_companies",
  customer: "romiku_formal_customers",
} as const;

const writableFields = {
  inquiry: [
    "status",
    "owner_id",
    "processing_notes",
    "outbound_company_id",
    "formal_customer_id",
  ],
  outbound: [
    "name",
    "brand_name",
    "country",
    "city",
    "address",
    "registration_number",
    "customer_type",
    "website",
    "social_urls",
    "purchasing_categories",
    "business_intelligence",
    "grade",
    "status",
    "owner_id",
    "notes",
  ],
  customer: [
    "name",
    "country",
    "status",
    "source_outbound_company_id",
    "logistics",
    "requirements",
    "owner_id",
    "notes",
  ],
};

export function toWorkflowWrite(
  kind: WorkflowKind,
  values: Record<string, unknown>,
) {
  if (kind !== "inquiry" && !String(values.name || "").trim())
    throw new Error("公司／客户名称为必填项。");
  const allowed =
    kind === "outbound"
      ? outboundStatuses
      : kind === "inquiry"
        ? inquiryStatuses
        : undefined;
  if (allowed && !allowed.includes(String(values.status)))
    throw new Error("请选择允许的状态。");
  const write = Object.fromEntries(
    writableFields[kind]
      .filter((key) => key in values)
      .map((key) => [key, values[key] === "" ? null : values[key]]),
  );
  if (kind === "outbound") {
    if ("website" in write) write.website = normalizeUrl(write.website);
    if ("social_urls" in write)
      write.social_urls = normalizeUrlMap(write.social_urls);
  }
  if (kind === "customer" && write.requirements) {
    const requirements = { ...(write.requirements as Record<string, unknown>) };
    if ("shipping_mark_image_url" in requirements) {
      requirements.shipping_mark_image_url = normalizeUrl(
        requirements.shipping_mark_image_url,
      );
    }
    write.requirements = requirements;
  }
  return write;
}

export async function saveWorkflowRecord(
  provider: DataProvider,
  kind: WorkflowKind,
  values: Record<string, unknown>,
  previous?: RaRecord,
) {
  const data = toWorkflowWrite(kind, values);
  const resource = workflowResources[kind];
  return previous
    ? provider.update(resource, {
        id: previous.id,
        data,
        previousData: previous,
      })
    : provider.create(resource, { data });
}

export async function syncNextFollowup(
  provider: DataProvider,
  kind: "inquiry" | "outbound",
  id: Identifier,
) {
  const resource =
    kind === "inquiry"
      ? "romiku_website_inquiry_followups"
      : "romiku_outbound_followups";
  const key = kind === "inquiry" ? "inquiry_id" : "outbound_company_id";
  const history = await readRelated(provider, resource, { [key]: id });
  const state = deriveFollowupState(history as Followup[], "");
  const { data: parent } = await provider.getOne(workflowResources[kind], {
    id,
  });
  await provider.update(workflowResources[kind], {
    id,
    data: { next_follow_up_at: state.next_follow_up_at },
    previousData: parent,
  });
}
