import { describe, expect, it } from "vitest";
import { calculateSalesTax, isTaxableLineItem, shopTaxRatePercent } from "@/lib/tax";

const LINES = [
  { type: "LABOR", total: 100 },
  { type: "PART", total: 50 },
  { type: "FLUID", total: 20 },
];

describe("sales tax policy", () => {
  it("parts-only shops tax PART lines and leave labor/service lines alone", () => {
    const result = calculateSalesTax(LINES, 9.2);
    expect(result.taxableAmount).toBe(50);
    expect(result.taxAmount).toBe(4.6);
  });

  it("Washington shops tax labor and service lines too", () => {
    const result = calculateSalesTax(LINES, 9.2, true);
    expect(result.taxableAmount).toBe(170);
    expect(result.taxAmount).toBe(15.64);
  });

  it("handles decimal line totals without floating-point drift", () => {
    expect(calculateSalesTax([{ type: "PART", total: 19.99 }], 9.2).taxAmount).toBe(1.84);
  });

  it("marks parts always taxable, labor only when the shop taxes labor", () => {
    expect(isTaxableLineItem("PART")).toBe(true);
    expect(isTaxableLineItem("PART", true)).toBe(true);
    expect(isTaxableLineItem("LABOR")).toBe(false);
    expect(isTaxableLineItem("LABOR", true)).toBe(true);
    expect(isTaxableLineItem("SHOP_SUPPLY", true)).toBe(true);
    expect(isTaxableLineItem("DISCOUNT", true)).toBe(false);
    expect(isTaxableLineItem("TAX", true)).toBe(false);
  });

  it("normalizes legacy shop tax values to the Bremerton 9.2 percent", () => {
    expect(shopTaxRatePercent(0.092)).toBe(9.2);
    expect(shopTaxRatePercent(9.2)).toBe(9.2);
    expect(shopTaxRatePercent(0)).toBe(9.2);
    expect(shopTaxRatePercent(0.0825)).toBe(9.2);
    expect(shopTaxRatePercent(8.25)).toBe(9.2);
    expect(shopTaxRatePercent(0.105)).toBe(9.2);
  });
});
