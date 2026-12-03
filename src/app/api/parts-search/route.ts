import { createAnthropic } from "@/lib/ai-client";
import { NextRequest } from "next/server";
import { requireAuth, apiSuccess, apiError } from "@/lib/api-helpers";
import { ESTIMATE_SUPPLIERS, findSupplier, type Supplier } from "@/lib/suppliers";

const client = createAnthropic();

const PARTSTECH_BASE = (process.env.PARTSTECH_API_BASE_URL || "https://api.partstech.com").replace(/\/+$/, "");

// Live PartsTech catalog — activates automatically when PARTSTECH_API_KEY is set.
// PartsTech aggregates the national chains and jobbers under one API
// (docs: api.partstech.com), so AutoZone, O'Reilly, NAPA, Advance, Carquest and
// Worldpac results all come back labelled with the supplier they belong to.
async function searchPartsTech(query: string, year: string, make: string, model: string) {
  const apiKey = process.env.PARTSTECH_API_KEY;
  if (!apiKey) return [];

  const res = await fetch(`${PARTSTECH_BASE}/catalog/v2/parts/search`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      searchTerm: query,
      vehicle: year || make || model ? { year, make, model } : undefined,
      locationId: process.env.PARTSTECH_LOCATION_ID || undefined,
      limit: 20,
    }),
  });
  if (!res.ok) throw new Error(`PartsTech ${res.status}`);

  const data = await res.json();
  const parts = data?.parts || data?.results || data || [];
  return (Array.isArray(parts) ? parts : []).slice(0, 20).map((p: Record<string, unknown>) => {
    const supplierName =
      (p.supplierName as string) || (p.supplier as string) || ((p.location as Record<string, string>)?.name ?? "PartsTech");
    return {
      partNumber: p.partNumber || p.part_number || "",
      description: p.description || p.name || "",
      brand: (p.brand as Record<string, string>)?.brandName || p.brand || "",
      price: Number((p.pricing as Record<string, unknown>)?.list ?? p.price ?? 0),
      coreCharge: Number(p.coreCharge ?? 0),
      inStock: !!(p.inStock ?? p.quantity),
      stockQty: Number(p.quantity ?? p.stockQty ?? 0),
      location: p.supplierName || p.supplier || "",
      condition: p.condition || "New",
      warranty: p.warranty || "",
      supplier: supplierName,
      supplierSlug: findSupplier(String(supplierName))?.slug ?? null,
      estimated: false,
      live: true,
    };
  });
}

// AI-estimated catalog fallback — used when no live supplier API credentials are set.
// Every row is flagged `estimated: true` so the UI can require a human check before
// the part is added to a job or an order.
async function searchSupplier(supplier: Supplier, query: string, year: string, make: string, model: string) {
  if (!process.env.ANTHROPIC_API_KEY) return [];

  const message = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1000,
    messages: [
      {
        role: "user",
        content: `You are a parts catalog for ${supplier.name}. Generate realistic parts lookup results.

Vehicle: ${year} ${make} ${model}
Part query: "${query}"

Return JSON array (max 4 results):
[{
  "partNumber": "realistic part number",
  "description": "full part description",
  "brand": "brand name",
  "price": 45.99,
  "coreCharge": 0,
  "inStock": true,
  "stockQty": 3,
  "location": "store/warehouse code",
  "condition": "New",
  "warranty": "12 months / 12,000 miles"
}]

Use realistic pricing and OEM-accurate part numbers. Only return the JSON array.`,
      },
    ],
  });

  const text = (message.content[0] as { type: string; text: string }).text;
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];

  try {
    return JSON.parse(match[0])
      // A guessed part number with a "?" (or none at all) is worse than no result:
      // it ends up on a customer's estimate. Drop those rows.
      .filter((p: Record<string, unknown>) => {
        const partNumber = typeof p.partNumber === "string" ? p.partNumber.trim() : "";
        return partNumber.length > 0 && !/\?/.test(`${partNumber} ${String(p.description ?? "")}`);
      })
      .map((p: Record<string, unknown>) => ({
        ...p,
        supplier: supplier.name,
        supplierSlug: supplier.slug,
        estimated: true,
      }));
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const { error } = await requireAuth();
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q") || "";
  const year = searchParams.get("year") || "";
  const make = searchParams.get("make") || "";
  const model = searchParams.get("model") || "";

  if (!query) return apiError("q is required");

  // Prefer the live PartsTech catalog when credentials are configured;
  // otherwise fall back to AI-estimated pricing per supplier.
  const live = await searchPartsTech(query, year, make, model).catch(() => []);
  let results: unknown[] = live;

  if (!live.length) {
    const settled = await Promise.allSettled(
      ESTIMATE_SUPPLIERS.map((supplier) => searchSupplier(supplier, query, year, make, model)),
    );
    results = settled.flatMap((entry) => (entry.status === "fulfilled" ? entry.value : []));
  }

  if (!process.env.PARTSTECH_API_KEY && !process.env.ANTHROPIC_API_KEY) {
    return apiSuccess({
      results: [],
      query,
      vehicle: { year, make, model },
      live: false,
      estimated: false,
      configured: false,
      note: "Parts search isn't set up yet. Add PARTSTECH_API_KEY (live catalog) or ANTHROPIC_API_KEY (estimates) to turn it on.",
    });
  }

  const estimated = live.length === 0 && results.length > 0;
  return apiSuccess({
    configured: true,
    results,
    query,
    vehicle: { year, make, model },
    live: live.length > 0,
    estimated,
    note: live.length
      ? "Live supplier catalog via PartsTech"
      : "AI-estimated results — verify the part number, price and stock at the supplier before ordering. Add PARTSTECH_API_KEY for live supplier pricing.",
  });
}
