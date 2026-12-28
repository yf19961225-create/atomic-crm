import { afterEach, expect, it, vi } from "vitest";
import api from "../api/wyd-archive.js";

const root = "https://vddjodsbmuarshnytyvb.supabase.co";
function setup(admin: boolean, disabled = false) {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VITE_SUPABASE_URL", root);
  vi.stubEnv("SUPABASE_URL", root);
  vi.stubEnv("VITE_SB_PUBLISHABLE_KEY", "unit");
  vi.stubEnv("APOLLO_SEARCH_API_KEY", "");
  const get = vi.fn(async (url: string) => {
    if (url === root + "/rest/v1/rpc/romiku_research_library?dataset=prospects")
      return Response.json({
        firms: [{ id: "example" }],
        audit: { rows: [] },
        reviews: {},
        businessSources: {},
      });
    if (url === root + "/auth/v1/user")
      return Response.json({ id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" });
    if (url.startsWith(root + "/rest/v1/sales?"))
      return Response.json([{ administrator: admin, disabled }]);
    throw Error("Unexpected call");
  });
  vi.stubGlobal("fetch", get);
  return get;
}
const run = (auth = true, method = "GET") =>
  api.fetch(
    new Request("https://crm2.romiku.com/api/wyd-archive?apollo=review", {
      method,
      headers: auth ? { Authorization: "Bearer unit" } : {},
    }),
  );
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("blocks writes, anonymous requests and a mixed target before making any request", async () => {
  const get = setup(true);
  expect((await run(true, "POST")).status).toBe(405);
  expect((await run(false)).status).toBe(401);
  vi.stubEnv("SUPABASE_URL", "https://example.com");
  expect((await run()).status).toBe(503);
  expect(get).not.toHaveBeenCalled();
});
it.each([
  [false, false, 403],
  [true, true, 403],
  [true, false, 200],
] as const)(
  "production archive admin %s disabled %s yields %s without saving leads or spending credits",
  async (admin, disabled, status) => {
    const get = setup(admin, disabled);
    const r = await run();
    expect(r.status).toBe(status);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(get).toHaveBeenCalledTimes(status === 200 ? 3 : 2);
    if (status === 200)
      expect(await r.json()).toMatchObject({ available: false });
    else expect(await r.json()).toEqual({});
  },
);
