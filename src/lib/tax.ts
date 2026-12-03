/**
 * Sales-tax policy.
 *
 * Washington (this shop's state) taxes both parts *and* labor, so whether
 * service lines are taxable comes from `Shop.laborTaxable`. Shops outside WA can
 * leave it false for the traditional parts-only rule.
 */
export const DEFAULT_TAX_RATE_PERCENT = 9.2;

export function isTaxableLineItem(type?: string | null, laborTaxable = false) {
  if (type === "PART") return true;
  // A discount or an explicit tax line is never taxed again.
  if (type === "DISCOUNT" || type === "TAX") return false;
  return laborTaxable;
}

/**
 * Shop.taxRate is stored as a fraction (0.092). Older seeds wrote 8.25, the
 * Houston seed wrote 0.105 and a migration-created placeholder shop used 0, so
 * normalize those known legacy values to the shop's actual Bremerton rate.
 */
export function shopTaxRatePercent(stored: unknown) {
  const value = Number(stored);
  if (!Number.isFinite(value) || value === 0 || value === 0.0825 || value === 8.25 || value === 0.105) {
    return DEFAULT_TAX_RATE_PERCENT;
  }
  return value > 1 ? value : value * 100;
}

export function roundMoney(value: number) {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function calculateSalesTax(
  lineItems: { type?: string | null; total: unknown }[],
  taxRatePercent: number,
  laborTaxable = false,
) {
  const taxableAmount = roundMoney(
    lineItems
      .filter((item) => isTaxableLineItem(item.type, laborTaxable))
      .reduce((sum, item) => sum + (Number(item.total) || 0), 0),
  );
  const taxAmount = roundMoney(taxableAmount * ((Number(taxRatePercent) || 0) / 100));
  return { taxableAmount, taxAmount };
}
