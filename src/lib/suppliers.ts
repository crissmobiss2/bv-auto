// US auto parts supplier directory.
//
// This is the single list the app uses for three things:
//   1. "Add from directory" in the Vendors screen (prefills the vendor record).
//   2. Live parts search — suppliers with `estimates` are queried when no live
//      catalog key is configured; all results are labelled as estimates.
//   3. Matching an existing vendor (by name/alias) back to a directory entry, so
//      "AutoZone", "AZ" and "AutoZone Pro" are recognised as the same supplier.
//
// Portal URLs are the suppliers' own commercial/B2B ordering sites. Shop account
// numbers stay in the database (PartsVendor.accountNum); logins never do.

export type SupplierCategory = "national" | "jobber" | "regional" | "online" | "tire" | "specialty";

export interface Supplier {
  slug: string;
  name: string;
  /** Other names the same supplier shows up under on invoices and phones. */
  aliases: string[];
  category: SupplierCategory;
  /** Commercial/B2B ordering portal — stored as the vendor's website. */
  portalUrl?: string;
  /** Customer-facing search URL; `{query}` is replaced with the URL-encoded term. */
  searchUrl?: string;
  /** Query this supplier for AI-estimated pricing when no live catalog is configured. */
  estimates?: boolean;
  /** Live catalog coverage once a provider key is configured. */
  liveCatalog?: "partstech" | "nexpart" | "worldpac";
  notes?: string;
}

export const SUPPLIER_CATEGORIES: { id: SupplierCategory; label: string; hint: string }[] = [
  { id: "national", label: "National chains", hint: "AutoZone, O'Reilly, NAPA, Advance, Carquest, Pep Boys" },
  { id: "jobber", label: "Jobbers & warehouse distributors", hint: "Worldpac, Parts Authority, FMP, Parts Plus, Auto Value" },
  { id: "regional", label: "Regional / local", hint: "Baxter, Les Schwab and nearby independents" },
  { id: "online", label: "Online", hint: "RockAuto and other web-only sources" },
  { id: "specialty", label: "Specialty & performance", hint: "Summit Racing, JEGS" },
  { id: "tire", label: "Tires", hint: "Tire Rack, Discount Tire" },
];

export const SUPPLIERS: Supplier[] = [
  {
    slug: "autozone",
    name: "AutoZone",
    aliases: ["Auto Zone", "AutoZone Pro", "AutoZonePro", "AZ Pro"],
    category: "national",
    portalUrl: "https://www.autozonepro.com",
    searchUrl: "https://www.autozone.com/searchresult?searchText={query}",
    estimates: true,
    liveCatalog: "partstech",
    notes:
      "Commercial ordering runs on AutoZonePro.com. Ask the AutoZone help desk (1-866-853-6459) to enable Shop Anywhere so orders can be picked up at any store.",
  },
  {
    slug: "oreilly",
    name: "O'Reilly Auto Parts",
    aliases: ["OReilly", "O'Reilly", "OReilly Auto Parts", "O'Reilly Pro", "OReillyPro", "First Call Online"],
    category: "national",
    portalUrl: "https://www.oreillypro.com",
    searchUrl: "https://www.oreillyauto.com/search?q={query}",
    estimates: true,
    liveCatalog: "partstech",
    notes: "O'Reilly Pro (formerly First Call Online) also signs in through Nexpart with your O'Reilly credentials.",
  },
  {
    slug: "napa",
    name: "NAPA Auto Parts",
    aliases: ["NAPA", "NAPA PROLink", "PROLink"],
    category: "national",
    portalUrl: "https://www.napaprolink.com",
    searchUrl: "https://www.napaonline.com/en/search?text={query}",
    estimates: true,
    liveCatalog: "partstech",
    notes: "PROLink needs your 10-digit PROLink ID entered at each NAPA store you buy from.",
  },
  {
    slug: "advance",
    name: "Advance Auto Parts",
    aliases: ["Advance", "Advance Pro", "Advance Professional", "MyAdvance", "AAP"],
    category: "national",
    portalUrl: "https://my.advancepro.com",
    searchUrl: "https://shop.advanceautoparts.com/find/{query}",
    estimates: true,
    liveCatalog: "partstech",
    notes: "Professional ordering is at my.advancepro.com. Support: 1-877-280-5965.",
  },
  {
    slug: "carquest",
    name: "Carquest",
    aliases: ["Car Quest", "Carquest Auto Parts", "Carquest Pro", "WebLink"],
    category: "national",
    portalUrl: "https://www.carquest.com/pro/",
    searchUrl: "https://www.carquest.com/search?text={query}",
    estimates: true,
    liveCatalog: "partstech",
    notes: "Carquest is part of Advance Auto Parts; the same professional account covers both.",
  },
  {
    slug: "pepboys",
    name: "Pep Boys",
    aliases: ["PepBoys", "Pep Boys Auto"],
    category: "national",
    portalUrl: "https://www.pepboys.com",
    searchUrl: "https://www.pepboys.com/search?q={query}",
  },
  {
    slug: "worldpac",
    name: "Worldpac",
    aliases: ["World Pac", "speedDIAL", "Speed Dial", "Autopart International"],
    category: "jobber",
    portalUrl: "https://speeddial.worldpac.com",
    estimates: true,
    liveCatalog: "worldpac",
    notes: "OE and import specialists. speedDIAL 2.0 issues API tokens under Settings → API Tokens once a Worldpac account exists.",
  },
  {
    slug: "nexpart",
    name: "Nexpart",
    aliases: ["NexPart", "Nex Part", "WHI", "WHI Solutions"],
    category: "jobber",
    portalUrl: "https://www.nexpart.com",
    notes: "One login for many suppliers (O'Reilly Pro among them). Great for a mobile mechanic working several stores.",
  },
  {
    slug: "parts-authority",
    name: "Parts Authority",
    aliases: ["PartsAuthority"],
    category: "jobber",
    portalUrl: "https://www.partsauthority.com",
    searchUrl: "https://www.partsauthority.com/search?q={query}",
  },
  {
    slug: "factory-motor-parts",
    name: "Factory Motor Parts",
    aliases: ["FMP", "Factory Motorparts"],
    category: "jobber",
    portalUrl: "https://www.factorymotorparts.com",
    searchUrl: "https://www.factorymotorparts.com/search?q={query}",
  },
  {
    slug: "parts-plus",
    name: "Parts Plus",
    aliases: ["PartsPlus", "Pronto", "Pronto Network"],
    category: "jobber",
    portalUrl: "https://www.partsplusportal.com",
    notes: "WebShop ordering for Parts Plus / Pronto member stores.",
  },
  {
    slug: "auto-value",
    name: "Auto Value",
    aliases: ["AutoValue", "Federated"],
    category: "jobber",
    portalUrl: "https://myplaceforparts.com",
    notes: "Auto Value, Bumper to Bumper and Federated share the MyPlace4Parts ordering site.",
  },
  {
    slug: "bumper-to-bumper",
    name: "Bumper to Bumper",
    aliases: ["Bumper To Bumper", "B2B Auto Parts"],
    category: "jobber",
    portalUrl: "https://myplaceforparts.com",
    notes: "Orders through MyPlace4Parts with the same login as Auto Value.",
  },
  {
    slug: "baxter",
    name: "Baxter Auto Parts",
    aliases: ["Baxter", "Baxter Auto"],
    category: "regional",
    portalUrl: "https://www.baxterautoparts.com",
    searchUrl: "https://www.baxterautoparts.com/search?q={query}",
    notes: "Pacific Northwest independent chain — common around Kitsap and the Olympic Peninsula.",
  },
  {
    slug: "rockauto",
    name: "RockAuto",
    aliases: ["Rock Auto", "RockAuto.com"],
    category: "online",
    portalUrl: "https://www.rockauto.com",
    searchUrl: "https://www.rockauto.com/en/partsearch/?partnum={query}",
    notes: "No shop account; orders are prepaid. Good for the long-tail parts the chains don't stock.",
  },
  {
    slug: "summit-racing",
    name: "Summit Racing",
    aliases: ["SummitRacing", "Summit Racing Equipment"],
    category: "specialty",
    portalUrl: "https://www.summitracing.com",
    searchUrl: "https://www.summitracing.com/search?keyword={query}",
  },
  {
    slug: "jegs",
    name: "JEGS",
    aliases: ["Jegs"],
    category: "specialty",
    portalUrl: "https://www.jegs.com",
  },
  {
    slug: "tire-rack",
    name: "Tire Rack",
    aliases: ["TireRack"],
    category: "tire",
    portalUrl: "https://www.tirerack.com",
  },
  {
    slug: "discount-tire",
    name: "Discount Tire",
    aliases: ["DiscountTire", "America's Tire"],
    category: "tire",
    portalUrl: "https://www.discounttire.com",
    searchUrl: "https://www.discounttire.com/search?q={query}",
  },
  {
    slug: "les-schwab",
    name: "Les Schwab Tire Centers",
    aliases: ["Les Schwab", "LesSchwab"],
    category: "tire",
    portalUrl: "https://www.lesschwab.com",
  },
];

/** Lowercase, strip accents and punctuation so "O'Reilly" and "OReilly" match. */
export function normalizeSupplierName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const BY_SLUG = new Map(SUPPLIERS.map((s) => [s.slug, s]));

export function supplierBySlug(slug: string): Supplier | null {
  return BY_SLUG.get(slug) ?? null;
}

/**
 * Resolve a free-text supplier name ("AutoZone #4412", "OReilly Auto Parts")
 * to a directory entry. Exact name/alias matches win; otherwise a name that
 * starts with an alias at a word boundary matches ("autozone bremerton").
 */
export function findSupplier(name: string): Supplier | null {
  const needle = normalizeSupplierName(name);
  if (!needle) return null;

  const names = (s: Supplier) => [s.name, ...s.aliases].map(normalizeSupplierName);

  for (const supplier of SUPPLIERS) {
    if (names(supplier).includes(needle)) return supplier;
  }
  for (const supplier of SUPPLIERS) {
    if (names(supplier).some((alias) => alias.length >= 4 && needle.startsWith(`${alias} `))) return supplier;
  }
  return null;
}

/** Public search URL for a supplier (slug or name), or null when it has none. */
export function buildSupplierSearchUrl(supplierOrName: string, query: string): string | null {
  const supplier = supplierBySlug(supplierOrName) ?? findSupplier(supplierOrName);
  if (!supplier?.searchUrl) return null;
  return supplier.searchUrl.replace("{query}", encodeURIComponent(query));
}

/** Suppliers queried for AI estimates when no live catalog key is configured. */
export const ESTIMATE_SUPPLIERS = SUPPLIERS.filter((s) => s.estimates);
