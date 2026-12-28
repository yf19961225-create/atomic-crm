import Papa from "papaparse";
import {
  apolloGroup,
  domainOf,
  type ApolloPerson,
  type ApolloRow,
} from "../../../../../shared/apollo";
export function readCandidates(text: string, rows: ApolloRow[]) {
  if (text.length > 2000000) throw Error("请使用小于 2 MB 的 Apollo CSV");
  const csv = Papa.parse<Record<string, string>>(
    text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"),
    {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim().toLowerCase(),
    },
  );
  const fields = csv.meta.fields ?? [];
  if (
    csv.errors.length ||
    !fields.includes("title") ||
    !fields.some((h) => ["company", "company name"].includes(h)) ||
    !fields.some((h) =>
      ["website", "company website", "company domain"].includes(h),
    )
  )
    throw Error("请导出含职位、公司和官网的 Apollo 原始 CSV");
  const matches = new Map<string, ApolloPerson>();
  for (const x of csv.data) {
    const domain = domainOf(
      x.website || x["company website"] || x["company domain"],
    );
    const targets = rows.filter(
      (r) => domain && (r.domain === domain || r.reviewDomain === domain),
    );
    const company = (x.company || x["company name"] || "").trim(),
      title = x.title?.trim();
    const name = (
      x["full name"] ||
      x.name ||
      [x["first name"], x["last name"]].filter(Boolean).join(" ")
    ).trim();
    if (
      targets.length !== 1 ||
      !company ||
      !name ||
      name.length > 100 ||
      !title ||
      !apolloGroup(title) ||
      /^[=+@-]/.test(name)
    )
      continue;
    const id = targets[0].id;
    const email = x.email?.trim() ?? "";
    const emailHint =
      /^[\w.+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) &&
      !/^(info|sales|support|compras|contact|contacto|admin|hello|ventas|marketing|office|team|service|purchasing|enquiries|orders)@/i.test(
        email,
      ) &&
      domainOf(email.split("@")[1]) === domain &&
      !/^catch[- ]all$/i.test(
        x["primary email catch-all status"]?.trim() ?? "",
      ) &&
      !/^(unavailable|invalid|bounced|unverified)$/i.test(
        x["email status"]?.trim() ?? "",
      )
        ? email
        : undefined;
    const link = (x["person linkedin url"] || "")
      .trim()
      .replace(/^http:/i, "https:");
    const contact = x["apollo contact id"]?.trim() ?? "";
    const source = /^[a-f0-9]{24}$/i.test(contact)
      ? "https://app.apollo.io/#/contacts/" + contact
      : /^https:\/\/(?:[a-z]+\.)?linkedin\.com\/in\/[a-z0-9%_\-./]+$/i.test(
            link,
          )
        ? link
        : "https://app.apollo.io/#/people";
    const prior = matches.get(id);
    if (
      !prior ||
      (apolloGroup(prior.title) === "经营管理" &&
        apolloGroup(title) === "采购 / 进口")
    )
      matches.set(id, {
        company,
        title,
        name,
        source,
        emailHint,
        sourceStatus:
          emailHint && x["email status"]?.trim().toLowerCase() === "verified"
            ? "Apollo 标记已验证"
            : x["email status"]?.toLowerCase() === "verifying"
              ? "Apollo 验证中"
              : "待核对",
      });
  }
  return { matches, skipped: csv.data.length - matches.size };
}
