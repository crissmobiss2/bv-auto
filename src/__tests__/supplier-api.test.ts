import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/api-helpers", async (orig) => {
  const original = await orig<typeof import("@/lib/api-helpers")>();
  const session = { user: { id: "u1", shopId: "shop_1", role: "ADMIN" } };
  return {
    ...original,
    requireAuth: vi.fn(() => Promise.resolve({ error: null, session })),
    requireRole: vi.fn(() => Promise.resolve({ error: null, session })),
  };
});

const db = prisma as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>;

const existing = (over: Partial<Record<string, unknown>> = {}) => ({
  id: "v1",
  name: "AutoZone",
  accountNum: null,
  contactName: null,
  phone: null,
  email: null,
  website: "https://www.autozonepro.com",
  notes: null,
  ...over,
});

async function add(body: unknown) {
  const { POST } = await import("@/app/api/suppliers/route");
  return POST(new NextRequest("http://x/api/suppliers", { method: "POST", body: JSON.stringify(body) }));
}

describe("POST /api/suppliers", () => {
  beforeEach(() => {
    db.partsVendor = {
      findMany: vi.fn(() => Promise.resolve([])),
      create: vi.fn((args: { data: unknown }) => Promise.resolve({ id: "v1", ...(args.data as object) })),
      update: vi.fn((args: { data: unknown }) => Promise.resolve({ id: "v1", ...(args.data as object) })),
    };
  });

  it("creates AutoZone with the commercial portal and the shop's account number", async () => {
    const res = await add({ slug: "autozone", accountNum: "AZ-1234", phone: "(360) 555-0100" });
    expect(res.status).toBe(201);

    const data = db.partsVendor.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      name: "AutoZone",
      website: "https://www.autozonepro.com",
      accountNum: "AZ-1234",
      phone: "(360) 555-0100",
    });
  });

  it("updates the existing record instead of duplicating a supplier saved under an alias name", async () => {
    db.partsVendor.findMany.mockResolvedValue([{ id: "v9", name: "AutoZone #4412" }]);
    const res = await add({ slug: "autozone", accountNum: "AZ-9999" });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ created: false });
    expect(db.partsVendor.create).not.toHaveBeenCalled();
    const update = db.partsVendor.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: "v9" });
    expect(update.data).toMatchObject({ name: "AutoZone", accountNum: "AZ-9999" });
  });

  it("rejects an unknown supplier", async () => {
    const res = await add({ slug: "not-a-supplier" });
    expect(res.status).toBe(404);
    expect(db.partsVendor.create).not.toHaveBeenCalled();
  });

  it("requires a slug", async () => {
    const res = await add({ accountNum: "AZ-1" });
    expect(res.status).toBe(400);
  });
});

describe("GET /api/suppliers", () => {
  beforeEach(() => {
    db.partsVendor = {
      findMany: vi.fn(() => Promise.resolve([existing({ id: "v9", name: "Auto Zone" })])),
    };
  });

  it("returns the directory and marks already-added vendors, even when named differently", async () => {
    const { GET } = await import("@/app/api/suppliers/route");
    const res = await GET();
    expect(res.status).toBe(200);

    const body = (await res.json()) as { suppliers: { slug: string; vendor: { id: string } | null; portalUrl?: string }[]; catalog: { liveCatalog: boolean } };
    const autozone = body.suppliers.find((s) => s.slug === "autozone");
    expect(autozone?.portalUrl).toBe("https://www.autozonepro.com");
    expect(autozone?.vendor?.id).toBe("v9");
    expect(body.suppliers.find((s) => s.slug === "napa")?.vendor).toBeNull();
    expect(typeof body.catalog.liveCatalog).toBe("boolean");
  });
});
