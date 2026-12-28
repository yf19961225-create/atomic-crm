import { it, expect, vi, afterEach } from "vitest";
import { apolloPreview } from "./apollo.js";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const search = new URLSearchParams("apollo=search&domain=demo.example");
it("rejects unknown environments, ambiguous domains and makes no request without credentials", async () => {
  const f = vi.fn();
  vi.stubGlobal("fetch", f);
  vi.stubEnv("VERCEL_ENV", "development");
  await expect(apolloPreview(search)).rejects.toThrow(RangeError);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("APOLLO_SEARCH_API_KEY", "");
  expect(await apolloPreview(search)).toEqual({ status: "disabled" });
  await expect(
    apolloPreview(new URLSearchParams(search + "&domain=x.example")),
  ).rejects.toThrow(RangeError);
  expect(f).not.toHaveBeenCalled();
});
it.each([
  [403, "denied"],
  [429, "limited"],
  [500, "error"],
] as const)("stops on %i without retries", async (status, expected) => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("APOLLO_SEARCH_API_KEY", "fake");
  const f = vi.fn(async () => new Response("{}", { status }));
  vi.stubGlobal("fetch", f);
  expect(await apolloPreview(search)).toEqual({ status: expected });
  expect(f).toHaveBeenCalledTimes(1);
});
it("calls search only, strips contact fields and ignores other companies", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("APOLLO_SEARCH_API_KEY", "fake");
  const person = {
    name: "Demo Name",
    title: "Purchasing Manager",
    id: "abcdefgh",
    organization: { name: "Demo", primary_domain: "demo.example" },
    phone: "private",
    email: "private",
  };
  const f = vi.fn(async () =>
    Response.json({
      people: [
        person,
        {
          ...person,
          organization: { name: "Other", primary_domain: "other.example" },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", f);
  const result = await apolloPreview(search);
  expect(f).toHaveBeenCalledWith(
    "https://api.apollo.io/api/v1/mixed_people/api_search",
    expect.objectContaining({ method: "POST" }),
  );
  expect(f).toHaveBeenCalledTimes(1);
  expect(result).toMatchObject({
    status: "ok",
    candidates: [{ name: "Demo Name" }],
  });
  expect(JSON.stringify(result)).not.toContain("private");
});
