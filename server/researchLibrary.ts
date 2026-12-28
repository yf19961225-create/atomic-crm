import { audit } from "./apolloAudit.js";
import { businessSources, reviews } from "./contactSources.js";
import { mxSnapshot } from "./mxSnapshot.js";
import { setArchive, wydPayload } from "./wydPayload.js";

// Only called after the current request has passed the production admin check.
// Keep the two read-only datasets separate so normal requests skip the large RFC index.
export async function loadResearchLibrary(
  params: URLSearchParams,
  get: (path: string) => Promise<Response>,
) {
  const source = params.get("research");
  const mexico = source === "mx";
  if (params.has("live") || (source && source !== "web" && !mexico)) return;
  if (mexico ? mxSnapshot.index : wydPayload) return;
  const res = await get(
    "/rest/v1/rpc/romiku_research_library?dataset=" +
      (mexico ? "mx" : "prospects"),
  );
  if (!res.ok) throw Error("Archive unavailable");
  const data = await res.json();
  if (mexico) {
    if (!data?.hash || !data.index) throw Error("Missing RFC index");
    Object.assign(mxSnapshot, data);
    return;
  }
  if (
    !Array.isArray(data?.firms) ||
    !data.firms.length ||
    !Array.isArray(data.audit?.rows) ||
    !data.reviews ||
    !data.businessSources
  )
    throw Error("Missing reference data");
  Object.assign(audit, data.audit);
  Object.assign(reviews, data.reviews);
  Object.assign(businessSources, data.businessSources);
  setArchive(JSON.stringify(data.firms));
}
