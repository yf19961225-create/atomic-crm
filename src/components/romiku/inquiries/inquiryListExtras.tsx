import { useDataProvider, type RaRecord } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { shortDay } from "../shared/displayFormat";

/** Country (as typed on the website form, English or Chinese) → time zone. */
const countryZones: [string[], string][] = [
  [["china", "中国", "cn"], "Asia/Shanghai"],
  [["hong kong", "香港"], "Asia/Hong_Kong"],
  [["taiwan", "台湾"], "Asia/Taipei"],
  [["japan", "日本"], "Asia/Tokyo"],
  [["korea", "south korea", "韩国"], "Asia/Seoul"],
  [["singapore", "新加坡"], "Asia/Singapore"],
  [["malaysia", "马来西亚"], "Asia/Kuala_Lumpur"],
  [["thailand", "泰国"], "Asia/Bangkok"],
  [["vietnam", "viet nam", "越南"], "Asia/Ho_Chi_Minh"],
  [["philippines", "菲律宾"], "Asia/Manila"],
  [["indonesia", "印度尼西亚", "印尼"], "Asia/Jakarta"],
  [["india", "印度"], "Asia/Kolkata"],
  [["pakistan", "巴基斯坦"], "Asia/Karachi"],
  [["bangladesh", "孟加拉"], "Asia/Dhaka"],
  [["sri lanka", "斯里兰卡"], "Asia/Colombo"],
  [["united arab emirates", "uae", "阿联酋"], "Asia/Dubai"],
  [["saudi arabia", "沙特", "沙特阿拉伯"], "Asia/Riyadh"],
  [["qatar", "卡塔尔"], "Asia/Qatar"],
  [["kuwait", "科威特"], "Asia/Kuwait"],
  [["oman", "阿曼"], "Asia/Muscat"],
  [["israel", "以色列"], "Asia/Jerusalem"],
  [["turkey", "türkiye", "土耳其"], "Europe/Istanbul"],
  [["iran", "伊朗"], "Asia/Tehran"],
  [["iraq", "伊拉克"], "Asia/Baghdad"],
  [["kazakhstan", "哈萨克斯坦"], "Asia/Almaty"],
  [["russia", "俄罗斯"], "Europe/Moscow"],
  [["ukraine", "乌克兰"], "Europe/Kyiv"],
  [["poland", "波兰"], "Europe/Warsaw"],
  [["germany", "德国"], "Europe/Berlin"],
  [["france", "法国"], "Europe/Paris"],
  [["united kingdom", "uk", "england", "英国"], "Europe/London"],
  [["ireland", "爱尔兰"], "Europe/Dublin"],
  [["spain", "西班牙"], "Europe/Madrid"],
  [["portugal", "葡萄牙"], "Europe/Lisbon"],
  [["italy", "意大利"], "Europe/Rome"],
  [["netherlands", "荷兰"], "Europe/Amsterdam"],
  [["belgium", "比利时"], "Europe/Brussels"],
  [["switzerland", "瑞士"], "Europe/Zurich"],
  [["austria", "奥地利"], "Europe/Vienna"],
  [["sweden", "瑞典"], "Europe/Stockholm"],
  [["norway", "挪威"], "Europe/Oslo"],
  [["denmark", "丹麦"], "Europe/Copenhagen"],
  [["finland", "芬兰"], "Europe/Helsinki"],
  [["greece", "希腊"], "Europe/Athens"],
  [["romania", "罗马尼亚"], "Europe/Bucharest"],
  [["czech republic", "czechia", "捷克"], "Europe/Prague"],
  [["hungary", "匈牙利"], "Europe/Budapest"],
  [["egypt", "埃及"], "Africa/Cairo"],
  [["morocco", "摩洛哥"], "Africa/Casablanca"],
  [["algeria", "阿尔及利亚"], "Africa/Algiers"],
  [["tunisia", "突尼斯"], "Africa/Tunis"],
  [["nigeria", "尼日利亚"], "Africa/Lagos"],
  [["ghana", "加纳"], "Africa/Accra"],
  [["senegal", "塞内加尔"], "Africa/Dakar"],
  [["burkina faso", "布基纳法索"], "Africa/Ouagadougou"],
  [["cote d'ivoire", "ivory coast", "科特迪瓦"], "Africa/Abidjan"],
  [["cameroon", "喀麦隆"], "Africa/Douala"],
  [["kenya", "肯尼亚"], "Africa/Nairobi"],
  [["ethiopia", "埃塞俄比亚"], "Africa/Addis_Ababa"],
  [["tanzania", "坦桑尼亚"], "Africa/Dar_es_Salaam"],
  [["uganda", "乌干达"], "Africa/Kampala"],
  [["south africa", "南非"], "Africa/Johannesburg"],
  [["angola", "安哥拉"], "Africa/Luanda"],
  [["united states", "usa", "us", "america", "美国"], "America/New_York"],
  [["canada", "加拿大"], "America/Toronto"],
  [["mexico", "墨西哥"], "America/Mexico_City"],
  [["guatemala", "危地马拉"], "America/Guatemala"],
  [["costa rica", "哥斯达黎加"], "America/Costa_Rica"],
  [["panama", "巴拿马"], "America/Panama"],
  [["dominican republic", "多米尼加"], "America/Santo_Domingo"],
  [
    ["trinidad and tobago", "trinidad", "千里达", "特立尼达和多巴哥"],
    "America/Port_of_Spain",
  ],
  [["jamaica", "牙买加"], "America/Jamaica"],
  [["colombia", "哥伦比亚"], "America/Bogota"],
  [["venezuela", "委内瑞拉"], "America/Caracas"],
  [["ecuador", "厄瓜多尔"], "America/Guayaquil"],
  [["peru", "秘鲁"], "America/Lima"],
  [["bolivia", "玻利维亚"], "America/La_Paz"],
  [["chile", "智利"], "America/Santiago"],
  [["argentina", "阿根廷"], "America/Argentina/Buenos_Aires"],
  [["uruguay", "乌拉圭"], "America/Montevideo"],
  [["paraguay", "巴拉圭"], "America/Asuncion"],
  [["brazil", "brasil", "巴西"], "America/Sao_Paulo"],
  [["australia", "澳大利亚", "澳洲"], "Australia/Sydney"],
  [["new zealand", "新西兰"], "Pacific/Auckland"],
];
const zoneByCountry = new Map(
  countryZones.flatMap(([names, zone]) =>
    names.map((name) => [name, zone] as const),
  ),
);

export function countryTimeZone(country: unknown) {
  const key = String(country ?? "")
    .trim()
    .toLowerCase();
  return key ? zoneByCountry.get(key) : undefined;
}

export function localTime(country: unknown, now = new Date()) {
  const timeZone = countryTimeZone(country);
  if (!timeZone) return null;
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
}

const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");

/** Email and WhatsApp open directly: mail client, or a wa.me chat. */
export function ContactLinks({ record }: { record: RaRecord }) {
  const phone = digits(record.whatsapp);
  if (!record.email && !record.whatsapp) return <>—</>;
  return (
    <>
      {record.email && (
        <a
          className="block truncate text-primary hover:underline"
          title={record.email}
          href={`mailto:${record.email}`}
        >
          {record.email}
        </a>
      )}
      {record.whatsapp && (
        <a
          className="block truncate text-xs text-[#1d7a35] hover:underline"
          title={`WhatsApp: ${record.whatsapp}`}
          href={phone ? `https://wa.me/${phone}` : undefined}
          target="_blank"
          rel="noopener noreferrer"
        >
          WhatsApp: {record.whatsapp}
        </a>
      )}
    </>
  );
}

/** "下次 12-12 · 逾期 · 3 次" on one line; overdue in red. */
export function FollowupLine({
  next,
  count,
  overdue,
}: {
  next: string | null;
  count: number;
  overdue: boolean;
}) {
  const day = next
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(next))
    : null;
  return (
    <span className="whitespace-nowrap text-xs">
      {day ? (
        <span className={overdue ? "font-medium text-destructive" : undefined}>
          下次 {shortDay(day)}
          {overdue ? " · 逾期" : ""}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
      <span className="text-muted-foreground"> · {count} 次</span>
    </span>
  );
}

const freeMail = new Set([
  "gmail.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "aol.com",
  "qq.com",
  "163.com",
  "126.com",
  "protonmail.com",
  "gmx.com",
  "mail.ru",
  "yandex.ru",
]);
const domainOf = (email: unknown) => {
  const at = String(email ?? "")
    .toLowerCase()
    .split("@");
  return at.length === 2 && at[1] ? at[1].trim() : "";
};
const inList = (values: string[]) =>
  `(${values.map((value) => `"${value.replaceAll('"', '\\"')}"`).join(",")})`;

/**
 * Possible duplicates for the visible inquiries: another inquiry or a formal
 * customer contact with the same email or WhatsApp, or another inquiry on
 * this page from the same company email domain. Read-only.
 */
export function useDuplicateHints(rows: RaRecord[]) {
  const provider = useDataProvider();
  const emails = [
    ...new Set(rows.map((r) => String(r.email ?? "").trim()).filter(Boolean)),
  ].sort();
  const phones = [
    ...new Set(
      rows.map((r) => String(r.whatsapp ?? "").trim()).filter(Boolean),
    ),
  ].sort();
  const remote = useQuery({
    queryKey: ["inquiry-duplicates", emails, phones],
    enabled: emails.length + phones.length > 0,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const page = { page: 1, perPage: 200 };
      const sort = { field: "id", order: "ASC" as const };
      const read = (resource: string, field: string, values: string[]) =>
        values.length
          ? provider
              .getList(resource, {
                filter: { [`${field}@in`]: inList(values) },
                pagination: page,
                sort,
              })
              .then((r) => r.data)
          : Promise.resolve([] as RaRecord[]);
      const [inqEmail, inqPhone, contactEmail, contactPhone] =
        await Promise.all([
          read("romiku_website_inquiries", "email", emails),
          read("romiku_website_inquiries", "whatsapp", phones),
          read("romiku_customer_contacts", "email", emails),
          read("romiku_customer_contacts", "whatsapp", phones),
        ]);
      const contacts = [...contactEmail, ...contactPhone];
      const customers = contacts.length
        ? (
            await provider.getMany("romiku_formal_customers", {
              ids: [...new Set(contacts.map((c) => c.formal_customer_id))],
            })
          ).data
        : [];
      return { inquiries: [...inqEmail, ...inqPhone], contacts, customers };
    },
  });
  const hints = new Map<string, string>();
  for (const row of rows) {
    const email = String(row.email ?? "")
      .trim()
      .toLowerCase();
    const phone = digits(row.whatsapp);
    const sameContact = (other: RaRecord) =>
      (!!email &&
        String(other.email ?? "")
          .trim()
          .toLowerCase() === email) ||
      (phone.length >= 6 && digits(other.whatsapp) === phone);
    const contact = remote.data?.contacts.find(sameContact);
    if (contact) {
      const customer = remote.data?.customers.find(
        (c) => c.id === contact.formal_customer_id,
      );
      hints.set(
        String(row.id),
        `可能与正式客户「${customer?.name ?? contact.name}」重复（同邮箱或 WhatsApp）`,
      );
      continue;
    }
    const other = [...(remote.data?.inquiries ?? []), ...rows].find(
      (o) => o.id !== row.id && sameContact(o),
    );
    if (other) {
      hints.set(
        String(row.id),
        `可能与询盘 ${other.document_number ?? ""} 重复（同邮箱或 WhatsApp）`,
      );
      continue;
    }
    const domain = domainOf(row.email);
    const sameDomain =
      domain &&
      !freeMail.has(domain) &&
      rows.find((o) => o.id !== row.id && domainOf(o.email) === domain);
    if (sameDomain)
      hints.set(
        String(row.id),
        `可能与询盘 ${sameDomain.document_number ?? ""} 重复（同邮箱域名）`,
      );
  }
  return hints;
}
