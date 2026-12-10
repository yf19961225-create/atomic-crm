import { describe, expect, it } from "vitest";
import { containerFit, packingTotals } from "./packingTotals";

describe("packingTotals", () => {
  it("sums cartons, volume and gross weight across rows", () => {
    const totals = packingTotals([
      {
        cartons: 100,
        qty_per_carton: 20,
        length_cm: 60,
        width_cm: 40,
        height_cm: 35,
        carton_weight_kg: 16.5,
      },
      {
        cartons: 60,
        qty_per_carton: 25,
        length_cm: 55,
        width_cm: 45,
        height_cm: 40,
        carton_weight_kg: 16,
      },
    ]);
    expect(totals.cartons).toBe(160);
    expect(totals.cbm).toBeCloseTo(8.4 + 5.94, 5);
    expect(totals.weight).toBeCloseTo(1650 + 960, 5);
    expect(totals.missingSize).toBe(0);
  });

  it("counts rows that have no carton size", () => {
    const totals = packingTotals([{ cartons: 26, carton_weight_kg: 19.6 }]);
    expect(totals.missingSize).toBe(1);
    expect(totals.cbm).toBe(0);
  });
});

describe("containerFit", () => {
  it("suggests the smallest container that holds the volume", () => {
    expect(containerFit(18.42)).toMatchObject({ name: "20GP" });
    expect(containerFit(18.42)?.left).toBeCloseTo(9.58, 2);
    expect(containerFit(40)).toMatchObject({ name: "40GP" });
    expect(containerFit(60)).toMatchObject({ name: "40HQ" });
  });

  it("flags volumes that need more than one container", () => {
    expect(containerFit(90)).toMatchObject({ name: "多柜" });
  });

  it("returns nothing when there is no volume yet", () => {
    expect(containerFit(0)).toBeNull();
  });
});
