import { loadResearchLibrary } from "../server/researchLibrary.js";
import { apolloPreview } from "../server/apollo.js";
import { findContacts } from "../server/contacts.js";
import { research } from "../server/publicResearch.js";
import { queryDian } from "../server/dian.js";
import { querySunat } from "../server/sunatWeek.js";
import { assertDeploymentBuildTarget } from "../server/deploymentBuildTarget.js";
import { wydPayload } from "../server/wydPayload.js";

const headers = {
  "Cache-Control": "private, no-store",
  Vary: "Authorization",
  "Content-Type": "application/json; charset=utf-8",
};
const deny = (status: number) => new Response("{}", { status, headers });

export default {
  async fetch(request: Request) {
    const env = process.env.VERCEL_ENV;
    if (env !== "production" && env !== "preview") return deny(404);
    if (request.method !== "GET") return deny(405);
    const authorization = request.headers.get("authorization") ?? "";
    if (!/^Bearer [^\s]+$/i.test(authorization)) return deny(401);
    try {
      const target = assertDeploymentBuildTarget(process.env);
      const apikey = process.env.VITE_SB_PUBLISHABLE_KEY;
      if (target?.environment !== env || !apikey) return deny(503);
      const root = "https://" + target.projectRef + ".supabase.co";
      const get = (path: string) =>
        fetch(root + path, {
          headers: { authorization, apikey },
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        });
      const auth = await get("/auth/v1/user");
      if (!auth.ok) return deny(auth.status >= 500 ? 503 : 401);
      const { id } = await auth.json();
      if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id))
        return deny(401);
      const profile = await get(
        "/rest/v1/sales?select=administrator,disabled&user_id=eq." + id,
      );
      if (!profile.ok) return deny(503);
      const rows = await profile.json();
      if (
        !Array.isArray(rows) ||
        rows.length !== 1 ||
        rows[0]?.administrator !== true ||
        rows[0]?.disabled !== false
      )
        return deny(403);
      const params = new URL(request.url).searchParams;
      if (env === "production") await loadResearchLibrary(params, get);
      if (params.has("apollo")) {
        try {
          return Response.json(await apolloPreview(params), { headers });
        } catch (e) {
          return deny(e instanceof RangeError ? 400 : 502);
        }
      }
      if (params.has("people")) {
        try {
          return Response.json(await findContacts(params), { headers });
        } catch (e) {
          return deny(e instanceof RangeError ? 400 : 502);
        }
      }
      if (params.has("research")) {
        try {
          return Response.json(await research(params), { headers });
        } catch (e) {
          return deny(e instanceof RangeError ? 400 : 502);
        }
      }
      if (params.has("live")) {
        const live = params.get("live"),
          hs = params.get("hs") ?? "",
          tax = params.get("tax") ?? "";
        if (
          (live !== "sunat" && live !== "dian") ||
          !/^\d{10}$/.test(hs) ||
          (tax && !(live === "sunat" ? /^20\d{9}$/ : /^\d{5,12}$/).test(tax))
        )
          return deny(400);
        try {
          const report =
            live === "sunat"
              ? await querySunat(hs, tax)
              : await queryDian(hs, tax);
          const body = JSON.stringify(report);
          return Buffer.byteLength(body) > 4000000
            ? deny(422)
            : new Response(body, { headers });
        } catch (e) {
          return deny(e instanceof RangeError ? 422 : 502);
        }
      }
      if (!wydPayload) return deny(503);
      return new Response(wydPayload, { headers });
    } catch {
      return deny(503);
    }
  },
};
