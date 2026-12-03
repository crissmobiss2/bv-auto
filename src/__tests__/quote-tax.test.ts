import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/api-helpers", async (orig) => {
  const original = await orig<typeof import("@/lib/api-helpers")>();
  return {
    ...original,
    requireAuth: vi.fn(() => Promise.resolve({ error: null, session: { user: { id: "u1", shopId: "shop_1" } } })),
    logAudit: vi.fn(() => Promise.resolve()),
  };
});

const policy = { laborTaxable: true };
vi.mock("@/lib/shop", () => ({
  getShopTaxPolicy: vi.fn(() => Promise.resolve(policy)),
}));

const db = prisma as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>;

function quoteRequest(lineItems: unknown[]) {
  return new NextRequest("http://x/api/quotes", {
    method: "POST",
    body: JSON.stringify({ jobId: "job1", customerId: "cust1", taxRate: 9.2, lineItems }),
  });
}

const lines = [
  { type: "LABOR", description: "Compression test", quantity: 1, unitPrice: 100, sortOrder: 0 },
  { type: "PART", description: "Spark plug", quantity: 1, unitPrice: 50, sortOrder: 1 },
];

describe("POST /api/quotes tax policy", () => {
  beforeEach(() => {
    db.job = { findUnique: vi.fn(() => Promise.resolve({ id: "job1", customerId: "cust1" })), update: vi.fn(() => Promise.resolve({})) };
    db.quote = {
      findUnique: vi.fn(() => Promise.resolve(null)),
      create: vi.fn((args: { data: unknown }) => Promise.resolve({ id: "q1", ...(args.data as object) })),
    };
  });

  it("taxes labor when the shop is in WA (laborTaxable)", async () => {
    const { POST } = await import("@/app/api/quotes/route");
    const res = await POST(quoteRequest(lines));
    expect(res.status).toBe(201);

    const data = db.quote.create.mock.calls[0][0].data;
    expect(data.lineItems.create.map((li: { type: string; taxable: boolean }) => [li.type, li.taxable])).toEqual([
      ["LABOR", true],
      ["PART", true],
    ]);
    // 150 taxable at 9.2% = 13.80
    expect(data.taxAmount).toBe(13.8);
    expect(data.totalAmount).toBe(163.8);
  });

  it("leaves labor untaxed for a parts-only shop", async () => {
    policy.laborTaxable = false;
    const { POST } = await import("@/app/api/quotes/route");
    const res = await POST(quoteRequest(lines));
    expect(res.status).toBe(201);

    const data = db.quote.create.mock.calls[0][0].data;
    expect(data.lineItems.create.map((li: { type: string; taxable: boolean }) => [li.type, li.taxable])).toEqual([
      ["LABOR", false],
      ["PART", true],
    ]);
    // 50 taxable at 9.2% = 4.60
    expect(data.taxAmount).toBe(4.6);
  });
});
