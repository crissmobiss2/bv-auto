"use client";

import { useState } from "react";
import axios from "axios";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, Loader2, PackageCheck, Plus, Warehouse, Info, ExternalLink, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { buildSupplierSearchUrl } from "@/lib/suppliers";

interface CatalogResult {
  partNumber?: string;
  description: string;
  brand?: string;
  price: number;
  coreCharge?: number | null;
  inStock?: boolean;
  stockQty?: number | null;
  supplier?: string;
  estimated?: boolean;
  source: "catalog" | "shelf";
  quantityOnHand?: number;
  unitCost?: number;
}

export interface PickedPart {
  description: string;
  partNumber?: string;
  quantity: number;
  unitPrice: number;
  markup: number;
  /** True when the price/part number came from an AI estimate, not a live catalog. */
  estimated?: boolean;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  vehicle?: { year?: number; make?: string; model?: string } | null;
  defaultMarkup: number;
  onAdd: (parts: PickedPart[]) => void;
}

// Suppliers offered as "look it up yourself" links when no live catalog is configured.
const LOOKUP_SUPPLIERS = ["autozone", "oreilly", "napa", "advance"];

const roundMoney = (n: number) => Math.round(n * 100) / 100;

export function PartsCatalogDialog({ open, onOpenChange, vehicle, defaultMarkup, onAdd }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [picked, setPicked] = useState<PickedPart[]>([]);
  const [prevOpen, setPrevOpen] = useState(open);
  const [notice, setNotice] = useState("");
  const [configured, setConfigured] = useState(true);
  const [searchError, setSearchError] = useState("");
  const [manual, setManual] = useState({ description: "", partNumber: "", cost: "", qty: "1" });

  // Reset the dialog contents whenever it opens (adjust state during render,
  // the pattern React recommends over setState-in-effect)
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setResults([]);
      setPicked([]);
      setQty({});
      setSearched(false);
      setQuery("");
      setNotice("");
      setConfigured(true);
      setSearchError("");
      setManual({ description: "", partNumber: "", cost: "", qty: "1" });
    }
  }

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setSearched(true);
    setSearchError("");
    setNotice("");
    try {
      const [catalogRes, inventoryRes] = await Promise.allSettled([
        axios.get("/api/parts-search", {
          params: { q, year: vehicle?.year, make: vehicle?.make, model: vehicle?.model },
        }),
        axios.get("/api/inventory", { params: { q } }),
      ]);
      const shelf: CatalogResult[] =
        inventoryRes.status === "fulfilled"
          ? (Array.isArray(inventoryRes.value.data) ? inventoryRes.value.data : inventoryRes.value.data?.items || [])
              .filter((i: { isActive?: boolean }) => i.isActive !== false)
              .map((i: { partNumber?: string; name: string; description?: string; quantityOnHand: number; unitCost?: number }) => ({
                partNumber: i.partNumber,
                description: i.description || i.name,
                price: i.unitCost ?? 0,
                stockQty: i.quantityOnHand,
                source: "shelf" as const,
                quantityOnHand: i.quantityOnHand,
                unitCost: i.unitCost,
              }))
          : [];
      let catalog: CatalogResult[] = [];
      if (catalogRes.status === "fulfilled") {
        const data = catalogRes.value.data || {};
        setNotice(typeof data.note === "string" ? data.note : "");
        setConfigured(data.configured !== false);
        catalog = (data.results || []).map((r: Record<string, unknown>) => ({
          partNumber: r.partNumber as string | undefined,
          description: (r.description as string) || "",
          brand: r.brand as string | undefined,
          price: Number(r.price ?? 0),
          coreCharge: r.coreCharge as number | null,
          inStock: r.inStock as boolean | undefined,
          stockQty: r.stockQty as number | null,
          supplier: r.supplier as string | undefined,
          estimated: r.estimated === true,
          source: "catalog" as const,
        }));
      } else {
        const status = axios.isAxiosError(catalogRes.reason) ? catalogRes.reason.response?.status : null;
        setSearchError(
          status === 401
            ? "Your session expired. Refresh the page and sign in again."
            : status === 429
              ? "The parts catalog has hit its lookup limit for this month. Add the part manually below."
              : "The parts catalog could not be reached. Add the part manually below, or check live at AutoZone/O'Reilly.",
        );
      }
      setResults([...shelf, ...catalog]);
    } catch {
      setResults([]);
      setSearchError("The parts search failed. Add the part manually below.");
    } finally {
      setLoading(false);
    }
  };

  // Line items store the cost *before* markup; the quote applies `markup` on top.
  const costFor = (r: CatalogResult) => (r.source === "shelf" ? (r.unitCost ?? r.price) : r.price);

  const priceFor = (r: CatalogResult) => roundMoney(costFor(r) * (1 + defaultMarkup / 100));

  const toggle = (r: CatalogResult) => {
    const key = `${r.source}-${r.partNumber || r.description}`;
    const q = qty[key] || 1;
    setPicked((prev) => {
      const exists = prev.find((p) => p.partNumber === r.partNumber && p.description === r.description);
      if (exists) return prev.filter((p) => p !== exists);
      return [
        ...prev,
        {
          description: r.brand && !r.description.toLowerCase().includes(r.brand.toLowerCase()) ? `${r.brand} ${r.description}` : r.description,
          partNumber: r.partNumber,
          quantity: q,
          unitPrice: costFor(r),
          markup: defaultMarkup,
          estimated: r.estimated === true,
        },
      ];
    });
  };

  const isPicked = (r: CatalogResult) =>
    picked.some((p) => p.partNumber === r.partNumber && p.description === r.description);

  /**
   * Manual entry keeps the quote moving when no supplier API is connected or the
   * part simply isn't in the catalog (dealer-only, used, customer-supplied).
   */
  const addManual = () => {
    const description = manual.description.trim();
    const cost = parseFloat(manual.cost);
    if (!description || !Number.isFinite(cost) || cost < 0) return;
    const quantity = Math.max(1, parseInt(manual.qty, 10) || 1);
    const partNumber = manual.partNumber.trim() || undefined;
    setPicked((prev) => [
      ...prev.filter((p) => !(p.partNumber === partNumber && p.description === description)),
      {
        description,
        partNumber,
        quantity,
        unitPrice: cost,
        markup: defaultMarkup,
      },
    ]);
    setManual({ description: "", partNumber: "", cost: "", qty: "1" });
  };

  const addPicked = () => {
    if (picked.length === 0) return;
    if (
      picked.some((p) => p.estimated) &&
      !confirm("Some selected parts are AI estimates. Check the part numbers, prices and stock at the supplier before sending this quote.\n\nAdd them anyway?")
    ) {
      return;
    }
    onAdd(picked);
    onOpenChange(false);
  };

  const lookupLinks = query.trim()
    ? LOOKUP_SUPPLIERS.map((slug) => {
        const url = buildSupplierSearchUrl(slug, query.trim());
        const name = { autozone: "AutoZone", oreilly: "O'Reilly", napa: "NAPA", advance: "Advance" }[slug] ?? slug;
        return url ? { name, url } : null;
      }).filter((v): v is { name: string; url: string } => v !== null)
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Find Parts {vehicle?.year ? `— ${vehicle.year} ${vehicle.make} ${vehicle.model}` : ""}</DialogTitle>
        </DialogHeader>

        <div className="flex gap-2">
          <Input
            placeholder="e.g. brake pads, oil filter, 4T1BF1FK part number..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && search()}
            autoFocus
          />
          <Button onClick={search} disabled={loading || !query.trim()} className="shrink-0">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-xs text-gray-500 -mt-2">
          Searches your shelf stock first, then the parts catalog. Prices include your {defaultMarkup}% parts markup — edit the line after adding if needed.
        </p>

        {notice && (
          <div className={`flex items-start gap-2 text-xs rounded p-2 border ${configured ? "text-amber-700 bg-amber-50 border-amber-200" : "text-blue-700 bg-blue-50 border-blue-200"}`}>
            <Info className="h-3 w-3 mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {searchError && (
          <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
            <Info className="h-3 w-3 mt-0.5 shrink-0" />
            <span>{searchError}</span>
          </div>
        )}

        <div className="space-y-2 min-h-[120px]">
          {loading && (
            <div className="text-center text-gray-500 py-6 text-sm">Searching catalog...</div>
          )}
          {!loading && searched && results.length === 0 && (
            <div className="text-center text-gray-500 py-4 text-sm space-y-2">
              <p>No parts found{configured ? ". Try a different search term" : " — parts search isn't connected yet"}.</p>
              {!configured && (
                <p className="text-xs text-gray-400">Add the part manually below, or look it up at the supplier:</p>
              )}
              {lookupLinks.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {lookupLinks.map((l) => (
                    <a
                      key={l.url}
                      href={l.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 rounded border border-blue-200 px-2 py-1"
                    >
                      {l.name} <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
          {results.map((r, idx) => {
            const key = `${r.source}-${r.partNumber || r.description}-${idx}`;
            return (
              <div
                key={key}
                className={`flex items-center gap-3 p-3 rounded-lg border text-sm ${
                  isPicked(r) ? "border-blue-400 bg-blue-50" : "border-gray-200"
                }`}
              >
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">
                    {r.brand ? `${r.brand} — ` : ""}{r.description}
                  </p>
                  <div className="flex flex-wrap gap-x-3 text-xs text-gray-500 mt-0.5">
                    {r.partNumber && <span className="font-mono">{r.partNumber}</span>}
                    {r.source === "shelf" ? (
                      <span className="text-green-700 font-medium flex items-center gap-1">
                        <Warehouse className="h-3 w-3" /> On shelf · {r.quantityOnHand} in stock
                      </span>
                    ) : (
                      <>
                        {r.supplier && <span>{r.supplier}</span>}
                        {r.estimated && <Badge className="text-[10px] bg-amber-100 text-amber-800 border-amber-200">AI estimate</Badge>}
                        {r.inStock != null && (
                          <span className={r.inStock ? "text-green-600" : "text-orange-600"}>
                            {r.inStock ? `In stock${r.stockQty ? ` (${r.stockQty})` : ""}` : "Check availability"}
                          </span>
                        )}
                      </>
                    )}
                    {r.coreCharge ? <span>Core: {formatCurrency(r.coreCharge)}</span> : null}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-semibold">{formatCurrency(priceFor(r))}</p>
                  <p className="text-[10px] text-gray-400">after {defaultMarkup}% markup</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Input
                    type="number"
                    min="1"
                    value={qty[key] || 1}
                    onChange={(e) => setQty({ ...qty, [key]: parseInt(e.target.value) || 1 })}
                    className="w-16 h-8"
                  />
                  <Button
                    size="sm"
                    variant={isPicked(r) ? "default" : "outline"}
                    onClick={() => toggle(r)}
                  >
                    {isPicked(r) ? <PackageCheck className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Manual entry — always available */}
        <div className="rounded-lg border border-dashed border-gray-300 p-3 space-y-2">
          <p className="text-xs font-medium text-gray-700">Add a part manually</p>
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
            <Input
              className="col-span-2 sm:col-span-4 h-8 text-sm"
              placeholder="Description *"
              value={manual.description}
              onChange={(e) => setManual({ ...manual, description: e.target.value })}
            />
            <Input
              className="col-span-2 sm:col-span-3 h-8 text-sm font-mono"
              placeholder="Part #"
              value={manual.partNumber}
              onChange={(e) => setManual({ ...manual, partNumber: e.target.value })}
            />
            <Input
              className="col-span-1 sm:col-span-2 h-8 text-sm"
              type="number"
              min="0"
              step="0.01"
              placeholder="Cost $"
              value={manual.cost}
              onChange={(e) => setManual({ ...manual, cost: e.target.value })}
            />
            <Input
              className="col-span-1 h-8 text-sm"
              type="number"
              min="1"
              placeholder="Qty"
              value={manual.qty}
              onChange={(e) => setManual({ ...manual, qty: e.target.value })}
            />
            <Button
              className="col-span-2 h-8 text-xs"
              variant="outline"
              onClick={addManual}
              disabled={!manual.description.trim() || manual.cost === ""}
            >
              <Plus className="h-3 w-3 mr-1" /> Add
            </Button>
          </div>
          <p className="text-[11px] text-gray-400">
            Use the store&apos;s price as the cost; your {defaultMarkup}% parts markup is added automatically.
          </p>
        </div>

        {picked.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <p className="text-xs font-medium text-gray-700">Selected parts</p>
            {picked.map((p, i) => (
              <div key={`${p.partNumber || p.description}-${i}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">
                  {p.quantity} × {p.description}
                  {p.partNumber ? <span className="font-mono text-xs text-gray-400"> · {p.partNumber}</span> : null}
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {formatCurrency(roundMoney(p.unitPrice * (1 + p.markup / 100) * p.quantity))}
                  <Button
                    aria-label={`Remove ${p.description}`}
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-red-500"
                    onClick={() => setPicked((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between border-t pt-3">
          <p className="text-sm text-gray-500">{picked.length} part{picked.length === 1 ? "" : "s"} selected</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={addPicked} disabled={picked.length === 0}>
              Add to Quote
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
