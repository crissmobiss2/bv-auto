import { describe, it, expect } from "vitest";
import {
  ESTIMATE_SUPPLIERS,
  SUPPLIERS,
  buildSupplierSearchUrl,
  findSupplier,
  normalizeSupplierName,
  supplierBySlug,
} from "@/lib/suppliers";

describe("supplier directory", () => {
  it("has unique slugs and unique normalised names", () => {
    const slugs = SUPPLIERS.map((s) => s.slug);
    const names = SUPPLIERS.map((s) => normalizeSupplierName(s.name));
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it("never lets one supplier's alias shadow another supplier", () => {
    const owner = new Map<string, string>();
    for (const supplier of SUPPLIERS) {
      for (const alias of [supplier.name, ...supplier.aliases]) {
        const key = normalizeSupplierName(alias);
        const existing = owner.get(key);
        expect(existing === undefined || existing === supplier.slug, `${alias} is claimed by ${existing} and ${supplier.slug}`).toBe(true);
        owner.set(key, supplier.slug);
      }
    }
  });

  it("keeps portal and search URLs https and well-formed", () => {
    for (const supplier of SUPPLIERS) {
      for (const url of [supplier.portalUrl, supplier.searchUrl]) {
        if (!url) continue;
        expect(url.startsWith("https://"), `${supplier.slug} → ${url}`).toBe(true);
        const built = supplier.searchUrl === url ? url.replace("{query}", "test") : url;
        expect(() => new URL(built)).not.toThrow();
      }
    }
  });

  it("lists AutoZone with the commercial portal and a public search link", () => {
    const autozone = supplierBySlug("autozone");
    expect(autozone).not.toBeNull();
    expect(autozone?.portalUrl).toBe("https://www.autozonepro.com");
    expect(buildSupplierSearchUrl("autozone", "front brake pads")).toBe(
      "https://www.autozone.com/searchresult?searchText=front%20brake%20pads",
    );
  });

  it("covers the national chains, jobbers, tires and speciality vendors a US shop uses", () => {
    const names = SUPPLIERS.map((s) => s.name);
    for (const required of [
      "AutoZone",
      "O'Reilly Auto Parts",
      "NAPA Auto Parts",
      "Advance Auto Parts",
      "Carquest",
      "Worldpac",
      "Parts Authority",
      "Factory Motor Parts",
      "RockAuto",
      "Tire Rack",
    ]) {
      expect(names).toContain(required);
    }
  });
});

describe("findSupplier", () => {
  it("matches the canonical name regardless of case or punctuation", () => {
    expect(findSupplier("AUTOZONE")?.slug).toBe("autozone");
    expect(findSupplier("OReilly Auto Parts")?.slug).toBe("oreilly");
    expect(findSupplier("O'Reilly")?.slug).toBe("oreilly");
    expect(findSupplier("World Pac")?.slug).toBe("worldpac");
  });

  it("matches store suffixes such as 'AutoZone #4412' and 'NAPA Auto Parts - Bremerton'", () => {
    expect(findSupplier("AutoZone #4412")?.slug).toBe("autozone");
    expect(findSupplier("Auto Zone - Bremerton")?.slug).toBe("autozone");
    expect(findSupplier("NAPA Auto Parts - Bremerton")?.slug).toBe("napa");
    expect(findSupplier("O'Reilly Auto Parts #2210")?.slug).toBe("oreilly");
  });

  it("does not guess at unknown vendors", () => {
    expect(findSupplier("Bob's Garage Parts")).toBeNull();
    expect(findSupplier("")).toBeNull();
  });
});

describe("buildSupplierSearchUrl", () => {
  it("URL-encodes the query and accepts a name or a slug", () => {
    expect(buildSupplierSearchUrl("O'Reilly Auto Parts", "5w-30 oil")).toBe(
      "https://www.oreillyauto.com/search?q=5w-30%20oil",
    );
    expect(buildSupplierSearchUrl("napa", "P01234")).toBe("https://www.napaonline.com/en/search?text=P01234");
  });

  it("returns null when the supplier has no public search page", () => {
    expect(buildSupplierSearchUrl("nexpart", "alternator")).toBeNull();
    expect(buildSupplierSearchUrl("Bob's Garage", "alternator")).toBeNull();
  });
});

describe("estimate suppliers", () => {
  it("only queries suppliers with a portal and a note the shop can act on", () => {
    expect(ESTIMATE_SUPPLIERS.length).toBeGreaterThanOrEqual(5);
    for (const supplier of ESTIMATE_SUPPLIERS) {
      expect(supplier.portalUrl, supplier.slug).toBeTruthy();
      expect(supplier.notes, supplier.slug).toBeTruthy();
    }
  });

  it("includes AutoZone so a mobile mechanic sees it in parts search", () => {
    expect(ESTIMATE_SUPPLIERS.map((s) => s.slug)).toContain("autozone");
  });
});
