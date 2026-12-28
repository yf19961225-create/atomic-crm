import { expect, it } from "vitest";
import { estimate, quantity, validBudget } from "./apolloBudget";
const b = {
  total: 80,
  balance: 76,
  cap: 75,
  emails: 0,
  phones: 0,
  revision: 1,
  checked: "2026-12-28T03:00:00Z",
  now: "2026-12-28T04:00:00Z",
  renews: "2027-01-12T08:00:00Z",
};
it("separates verified balance, bonus and monthly cap", () => {
  expect(validBudget(b)).toBe(true);
  expect(estimate(b, 3, 0)).toMatchObject({
    used: 4,
    left: 71,
    cost: 3,
    error: "",
  });
  expect(estimate(b, 7, 8)).toMatchObject({ cost: 71, error: "" });
  expect(estimate(b, 0, 9).error).toMatch(/上限/);
  expect(estimate(b, 5, 9).error).toMatch(/余额/);
  expect(estimate({ ...b, cap: 0 }, 1, 0).left).toBe(0);
});
it("a hold blocks repeated requests without reporting the credits as spent", () => {
  expect(estimate({ ...b, emails: 3, phones: 1 }, 1, 0)).toMatchObject({
    used: 4,
    held: 11,
    left: 60,
    error: "请先结算上次预留",
  });
});
it("blocks malformed numbers and invalid snapshots", () => {
  for (const s of ["", "-1", "0.3", "1e2", " ", "9999"])
    expect(quantity(s)).toBeNaN();
  expect(validBudget({ ...b, cap: 76 })).toBe(false);
  expect(validBudget({ ...b, balance: 81 })).toBe(false);
  expect(validBudget({ ...b, checked: "" })).toBe(false);
  for (const n of [-1, NaN, 0.5, 0])
    expect(estimate(b, n, 0).error).toBeTruthy();
});
it("requires a manual check after 24h or renewal", () => {
  expect(estimate({ ...b, now: "2026-12-29T04:00:00Z" }, 1, 0).stale).toBe(
    true,
  );
  expect(
    estimate({ ...b, now: b.renews, checked: b.renews }, 0, 1),
  ).toMatchObject({ expired: true, stale: true });
});
