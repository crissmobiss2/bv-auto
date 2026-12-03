import { prisma } from "@/lib/prisma";

// AUTH-010 / DATA-001 (option B): records carry no shopId, so a second shop would see
// every other shop's customers and invoices. Until real tenant scoping exists, the app
// runs exactly one shop.
export const SINGLE_SHOP_LOCK = 724_002;
export const SINGLE_SHOP_MESSAGE =
  "This app runs a single shop. Edit the existing shop instead of adding another.";
export const ONLY_SHOP_MESSAGE = "The shop can't be deactivated: it is the only shop.";

export async function getDefaultShop() {
  return prisma.shop.findFirst({
    where: { isActive: true },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { name: true, phone: true, email: true, logoUrl: true, city: true, state: true, laborTaxable: true },
  });
}

/** Whether service/labor lines are taxed, from the default shop's settings. */
export async function getShopTaxPolicy() {
  const shop = await getDefaultShop().catch(() => null);
  return { laborTaxable: shop?.laborTaxable ?? false };
}

export const DEFAULT_SHOP_NAME = process.env.DEFAULT_SHOP_NAME || "B&V Mobile Mechanic";
/** Bremerton / Silverdale / Port Orchard / Bainbridge / Kingston on the Kitsap Peninsula, WA. */
export const DEFAULT_SHOP_LOCATION = process.env.DEFAULT_SHOP_LOCATION || "Kitsap Peninsula, WA";
export const DEFAULT_SHOP_PHONE = process.env.DEFAULT_SHOP_PHONE || "(360) 593-5691";
export const DEFAULT_SHOP_EMAIL = process.env.DEFAULT_SHOP_EMAIL || "bandvmobilemechanic@gmail.com";
export const SHOP_WEBSITE = process.env.NEXT_PUBLIC_SHOP_WEBSITE || "https://www.bandvmobilemechanic.com";

// Names written by older seeds/migrations. Existing rows may not have the
// latest branding migration yet, so keep customer-facing documents correct.
const LEGACY_SHOP_NAMES = new Set(["B&V Mobile Auto", "My Shop"]);
// Contact details from older seeds/migrations (Houston, TX shop). Stored as digits only.
const LEGACY_PHONES = new Set(["5551234567", "5552345678"]);
const LEGACY_EMAILS = new Set(["service@bvauto.com"]);
// The first seed placed the shop in Houston, TX. Until the row is edited in
// Settings → Shops, show the real service area instead.
const LEGACY_CITIES = new Set(["houston"]);
const LEGACY_STATES = new Set(["tx", "texas"]);

export function shopDisplayName(name?: string | null) {
  const trimmed = name?.trim();
  return trimmed && !LEGACY_SHOP_NAMES.has(trimmed) ? trimmed : DEFAULT_SHOP_NAME;
}

export function shopDisplayLocation(city?: string | null, state?: string | null) {
  const c = city?.trim();
  const s = state?.trim();
  if (c && s && !LEGACY_CITIES.has(c.toLowerCase()) && !LEGACY_STATES.has(s.toLowerCase())) {
    return `${c}, ${s}`;
  }
  return DEFAULT_SHOP_LOCATION;
}

/** Customer-facing identity of the shop: used in texts, emails, PDFs and public pages. */
export async function getBranding() {
  const shop = await getDefaultShop().catch(() => null);
  const phone = shop?.phone?.replace(/[^0-9+().\-\sx]/g, "") || "";
  const email = shop?.email?.trim() || "";
  return {
    name: shopDisplayName(shop?.name),
    phone: phone && !LEGACY_PHONES.has(phone.replace(/\D/g, "")) ? phone : DEFAULT_SHOP_PHONE,
    email: email && !LEGACY_EMAILS.has(email) ? email : DEFAULT_SHOP_EMAIL,
    logoUrl: shop?.logoUrl || null,
    location: shopDisplayLocation(shop?.city, shop?.state),
    website: SHOP_WEBSITE,
  };
}

export async function getShopPhone(): Promise<string | null> {
  const shop = await getDefaultShop().catch(() => null);
  // Strip anything that isn't a phone character so the value is safe to
  // interpolate into generated HTML/SMS.
  const phone = shop?.phone?.replace(/[^0-9+().\-\sx]/g, "") || "";
  return phone && !LEGACY_PHONES.has(phone.replace(/\D/g, "")) ? phone : DEFAULT_SHOP_PHONE;
}
