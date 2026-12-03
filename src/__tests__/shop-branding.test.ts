import { describe, it, expect, vi, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { DEFAULT_SHOP_LOCATION, getBranding, getShopPhone, getShopTaxPolicy, shopDisplayLocation } from "@/lib/shop";

const db = prisma as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>;

describe("shop branding", () => {
  beforeEach(() => {
    db.shop = { findFirst: vi.fn() };
  });

  it("shows the real Kitsap location and contact details instead of the legacy Houston seed", async () => {
    db.shop.findFirst.mockResolvedValue({
      name: "B&V Mobile Mechanic",
      phone: "5551234567",
      email: "service@bvauto.com",
      logoUrl: null,
      city: "Houston",
      state: "TX",
    });

    const brand = await getBranding();
    expect(brand.location).toBe(DEFAULT_SHOP_LOCATION);
    expect(brand.phone).toBe("(360) 593-5691");
    expect(brand.email).toBe("bandvmobilemechanic@gmail.com");
    expect(brand.website).toBe("https://www.bandvmobilemechanic.com");
    expect(await getShopPhone()).toBe("(360) 593-5691");
  });

  it("keeps contact details the shop has edited itself", async () => {
    db.shop.findFirst.mockResolvedValue({
      name: "B&V Mobile Mechanic",
      city: "Silverdale",
      state: "WA",
      phone: "(360) 555-0100",
      email: "shop@example.com",
    });

    const brand = await getBranding();
    expect(brand.location).toBe("Silverdale, WA");
    expect(brand.phone).toBe("(360) 555-0100");
    expect(brand.email).toBe("shop@example.com");
  });

  it("falls back to the service area when the shop row has no location", async () => {
    db.shop.findFirst.mockResolvedValue({ name: "B&V Mobile Mechanic", city: null, state: null });
    expect((await getBranding()).location).toBe(DEFAULT_SHOP_LOCATION);
  });

  it("reads the labor-tax switch from the shop settings", async () => {
    db.shop.findFirst.mockResolvedValue({ name: "B&V Mobile Mechanic", city: "Bremerton", state: "WA", laborTaxable: true });
    await expect(getShopTaxPolicy()).resolves.toEqual({ laborTaxable: true });

    db.shop.findFirst.mockResolvedValue({ name: "Other Shop", city: "Dallas", state: "TX", laborTaxable: false });
    await expect(getShopTaxPolicy()).resolves.toEqual({ laborTaxable: false });
  });
});

describe("shopDisplayLocation", () => {
  it("rejects the legacy Texas location and empty values", () => {
    expect(shopDisplayLocation("Houston", "TX")).toBe(DEFAULT_SHOP_LOCATION);
    expect(shopDisplayLocation(null, null)).toBe(DEFAULT_SHOP_LOCATION);
    expect(shopDisplayLocation("", "")).toBe(DEFAULT_SHOP_LOCATION);
  });

  it("keeps a real city and state", () => {
    expect(shopDisplayLocation("Bremerton", "WA")).toBe("Bremerton, WA");
  });
});
