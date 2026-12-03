import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, apiError, apiSuccess } from "@/lib/api-helpers";
import { PARTS_MANAGEMENT_ROLES } from "@/lib/role-access";
import { SUPPLIERS, findSupplier, supplierBySlug } from "@/lib/suppliers";

// The US supplier directory plus "add this supplier as a vendor" in one call.
// Adding a vendor is bookkeeping (name, account #, portal link) — it never needs
// an API key. Live pricing is a separate integration (see /api/parts-search).

const addSchema = z.object({
  slug: z.string().min(1),
  accountNum: z.string().trim().max(80).optional(),
  contactName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional(),
});

const vendorCard = {
  id: true,
  name: true,
  accountNum: true,
  contactName: true,
  phone: true,
  email: true,
  website: true,
  notes: true,
} as const;

export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

  const vendors = await prisma.partsVendor.findMany({
    where: { isActive: true },
    select: vendorCard,
  });

  // Match existing vendors back to the directory so the UI can show "Added".
  const bySlug = new Map<string, (typeof vendors)[number]>();
  for (const vendor of vendors) {
    const supplier = findSupplier(vendor.name);
    if (supplier && !bySlug.has(supplier.slug)) bySlug.set(supplier.slug, vendor);
  }

  return apiSuccess({
    catalog: {
      liveCatalog: Boolean(process.env.PARTSTECH_API_KEY),
      liveProvider: "PartsTech",
      estimates: Boolean(process.env.ANTHROPIC_API_KEY),
    },
    suppliers: SUPPLIERS.map((supplier) => ({
      ...supplier,
      vendor: bySlug.get(supplier.slug) ?? null,
    })),
  });
}

export async function POST(req: NextRequest) {
  // Vendor records are a purchasing action: shop-floor roles can still search
  // parts, but adding a vendor account stays with parts/dispatch/office roles.
  const { error } = await requireRole(PARTS_MANAGEMENT_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) return apiError(parsed.error.issues[0].message);

  const supplier = supplierBySlug(parsed.data.slug);
  if (!supplier) return apiError("Unknown supplier", 404);

  const accountNum = parsed.data.accountNum || null;
  const contactName = parsed.data.contactName || null;
  const phone = parsed.data.phone || null;
  const email = parsed.data.email || null;
  const notes = parsed.data.notes || null;

  const vendors = await prisma.partsVendor.findMany({ where: { isActive: true }, select: { id: true, name: true } });
  const existing = vendors.find((v) => findSupplier(v.name)?.slug === supplier.slug);

  if (existing) {
    // Re-adding a supplier fills in the account details instead of duplicating it.
    const vendor = await prisma.partsVendor.update({
      where: { id: existing.id },
      data: {
        name: supplier.name,
        website: supplier.portalUrl ?? undefined,
        ...(accountNum ? { accountNum } : {}),
        ...(contactName ? { contactName } : {}),
        ...(phone ? { phone } : {}),
        ...(email ? { email } : {}),
        ...(notes ? { notes } : {}),
      },
      select: vendorCard,
    });
    return apiSuccess({ vendor, created: false });
  }

  const vendor = await prisma.partsVendor.create({
    data: {
      name: supplier.name,
      website: supplier.portalUrl ?? null,
      accountNum,
      contactName,
      phone,
      email,
      notes: notes ?? supplier.notes ?? null,
    },
    select: vendorCard,
  });

  return apiSuccess({ vendor, created: true }, 201);
}
