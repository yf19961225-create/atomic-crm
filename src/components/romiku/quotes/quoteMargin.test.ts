import { expect, it } from "vitest";
import {
  costInQuoteCurrency,
  marginPercent,
  nextVersionName,
} from "./quoteMargin";

it("converts a CNY cost into a USD quote with the quote's own rate", () => {
  // Arrange
  const cost = { cost: 71.2, currency: "CNY" };

  // Act
  const unitCost = costInQuoteCurrency(cost, "USD", 7.12);

  // Assert
  expect(unitCost).toBeCloseTo(10);
  expect(marginPercent(12.5, unitCost)).toBeCloseTo(20);
});

it("leaves the margin unknown when the rate needed for conversion is missing", () => {
  const unitCost = costInQuoteCurrency(
    { cost: 50, currency: "CNY" },
    "USD",
    null,
  );
  expect(unitCost).toBeNull();
  expect(marginPercent(10, unitCost)).toBeNull();
});

it("uses a same-currency cost as is and ignores a zero selling price", () => {
  expect(costInQuoteCurrency({ cost: 8, currency: "USD" }, "USD", null)).toBe(
    8,
  );
  expect(marginPercent(0, 8)).toBeNull();
});

it("numbers copied quote versions V2, V3 …", () => {
  expect(nextVersionName("QT-2026-0088")).toBe("QT-2026-0088 V2");
  expect(nextVersionName("Kiwi kitchen V2")).toBe("Kiwi kitchen V3");
  expect(nextVersionName("")).toBe("V2");
});
