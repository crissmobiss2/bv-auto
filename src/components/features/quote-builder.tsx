"use client";

import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios, { type AxiosResponse } from "axios";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, Send, CheckCircle, XCircle, Brain, Loader2 } from "lucide-react";
import { formatCurrency, calculateLineItemTotal } from "@/lib/utils";
import { DEFAULT_TAX_RATE_PERCENT, calculateSalesTax, isTaxableLineItem, roundMoney } from "@/lib/tax";
import { PartsCatalogDialog, type PickedPart } from "@/components/features/parts-catalog-dialog";
import { ShoppingCart } from "lucide-react";
import { toast } from "@/components/ui/toaster";

const LINE_ITEM_TYPES = ["LABOR", "PART", "FLUID", "SUBLET", "SHOP_SUPPLY", "FEE", "DISCOUNT", "OTHER"];
// Only parts-type lines get a markup; labor is billed at the labor rate.
const MARKUP_TYPES = ["PART", "FLUID", "SUBLET", "SHOP_SUPPLY"];

type LineItem = {
  id?: string;
  type: string;
  description: string;
  partNumber?: string;
  quantity: number;
  unitPrice: number;
  markup?: number;
  discount?: number;
  taxable: boolean;
  total: number;
  notes?: string;
};

type Job = {
  id: string;
  title?: string;
  customerId: string;
  vehicle?: { year: number; make: string; model: string; mileage?: number };
  quote?: {
    id: string;
    quoteNumber: string;
    status: string;
    totalAmount: number;
    subtotal: number;
    taxAmount: number;
    taxRate: number;
    notes?: string;
    depositRequired?: number | null;
    lineItems: LineItem[];
  } | null;
};

export function QuoteBuilder({ job }: { job: Job }) {
  const queryClient = useQueryClient();
  const quote = job.quote;

  const [items, setItems] = useState<LineItem[]>(
    quote?.lineItems || [{ type: "LABOR", description: "", quantity: 1, unitPrice: 0, taxable: false, total: 0 }]
  );
  const [taxRate, setTaxRate] = useState(quote ? Number(quote.taxRate) : DEFAULT_TAX_RATE_PERCENT);
  const [notes, setNotes] = useState(quote?.notes || "");
  const [deposit, setDeposit] = useState(quote?.depositRequired ? String(Number(quote.depositRequired)) : "");
  const [editing, setEditing] = useState(!quote);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [shopLaborRate, setShopLaborRate] = useState(105);
  const [defaultPartsMarkup, setDefaultPartsMarkup] = useState(40);
  const [laborTaxable, setLaborTaxable] = useState(false);
  const [showPartsSearch, setShowPartsSearch] = useState(false);
  const [delivery, setDelivery] = useState<{ approvalUrl: string; emailStatus?: string; smsStatus?: string } | null>(null);
  const [emailDraft, setEmailDraft] = useState("");

  const deliveryReason = (() => {
    if (!delivery) return "";
    const reasons: string[] = [];
    const explain = (status: string | undefined, channel: "email" | "text") => {
      if (status === "no_contact") return `the customer has no ${channel === "email" ? "email" : "phone"} on file`;
      if (status === "not_configured") return `${channel === "email" ? "email" : "text"} sending isn't set up`;
      if (status === "failed") return `${channel} failed to send`;
      return null;
    };
    const email = explain(delivery.emailStatus, "email");
    const sms = explain(delivery.smsStatus, "text");
    if (email) reasons.push(email);
    if (sms) reasons.push(sms);
    return reasons.length ? reasons.join(" and ") : "no delivery method succeeded";
  })();

  const addPartsFromCatalog = (parts: PickedPart[]) => {
    setItems((prev) => [
      ...prev,
      ...parts.map((p) => ({
        type: "PART",
        description: p.description,
        partNumber: p.partNumber,
        quantity: p.quantity,
        unitPrice: p.unitPrice,
        markup: p.markup,
        taxable: isTaxableLineItem("PART", laborTaxable),
        total: calculateLineItemTotal(p.quantity, p.unitPrice, p.markup),
      })),
    ]);
  };

  useEffect(() => {
    axios.get("/api/shops/settings").then(({ data }) => {
      setShopLaborRate(data.laborRate || 105);
      setDefaultPartsMarkup(data.partsMarkup ?? 40);
      setLaborTaxable(Boolean(data.laborTaxable));
      // Only set tax rate for new quotes (not yet saved). The shop rate is a
      // percentage, e.g. 10.5 for 10.5%.
      if (!quote) setTaxRate(Number(data.taxRate) > 0 ? Number(data.taxRate) : DEFAULT_TAX_RATE_PERCENT);
    }).catch(() => {});
  }, [quote]);

  const runAiEstimate = async () => {
    setAiLoading(true); setAiError("");
    try {
      const res = await axios.post("/api/ai/estimate", {
        year: job.vehicle?.year,
        make: job.vehicle?.make,
        model: job.vehicle?.model,
        mileage: job.vehicle?.mileage,
        complaint: job.title || "General service",
        laborRate: shopLaborRate,
      });
      const data = res.data;
      const newItems: LineItem[] = [
        ...(data.laborItems || []).map((l: { description: string; hours: number; unitPrice: number; total: number }) => ({
          type: "LABOR", description: l.description, quantity: l.hours,
          unitPrice: l.unitPrice, taxable: isTaxableLineItem("LABOR", laborTaxable), total: l.total,
        })),
        ...(data.partItems || []).map((p: { description: string; partNumber?: string; quantity: number; unitPrice: number; total: number }) => ({
          type: "PART", description: p.description, partNumber: p.partNumber,
          quantity: p.quantity, unitPrice: p.unitPrice, taxable: isTaxableLineItem("PART", laborTaxable), total: p.total,
        })),
        ...(data.shopSupplies ? [{
          type: "SHOP_SUPPLY", description: "Shop Supplies", quantity: 1,
          unitPrice: data.shopSupplies, taxable: isTaxableLineItem("SHOP_SUPPLY", laborTaxable), total: data.shopSupplies,
        }] : []),
      ];
      setItems(newItems);
      if (data.notes) setNotes(data.notes);
    } catch (e: unknown) {
      setAiError((e as { response?: { data?: { error?: string } } })?.response?.data?.error || "AI estimate failed");
    } finally {
      setAiLoading(false);
    }
  };

  const addItem = () => {
    setItems([...items, { type: "LABOR", description: "", quantity: 1, unitPrice: 0, taxable: false, total: 0 }]);
  };

  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const updateItem = (index: number, field: keyof LineItem, value: string | number | boolean) => {
    const updated = [...items];
    (updated[index] as Record<string, unknown>)[field] = value;
    const item = updated[index];
    // Sales tax follows the line type: parts are taxable, labor is not.
    if (field === "type") {
      item.taxable = isTaxableLineItem(String(value), laborTaxable);
      // Auto-apply the shop's default markup when a line becomes a parts-type item.
      if (MARKUP_TYPES.includes(String(value)) && !item.markup) {
        item.markup = defaultPartsMarkup;
      }
    }
    item.total = calculateLineItemTotal(
      Number(item.quantity),
      Number(item.unitPrice),
      item.markup ? Number(item.markup) : undefined,
      item.discount ? Number(item.discount) : undefined
    );
    setItems(updated);
  };

  const subtotal = roundMoney(items.filter(i => i.type !== "DISCOUNT").reduce((s, i) => s + i.total, 0));
  const { taxAmount } = calculateSalesTax(items, taxRate, laborTaxable);
  const total = roundMoney(subtotal + taxAmount);

  const saveMutation = useMutation({
    mutationFn: async (): Promise<AxiosResponse> => {
      if (quote) {
        return axios.patch(`/api/quotes/${quote.id}`, { lineItems: items, taxRate, notes, depositRequired: deposit ? parseFloat(deposit) : null });
      }
      return axios.post("/api/quotes", {
        jobId: job.id,
        customerId: job.customerId,
        lineItems: items,
        taxRate,
        notes,
        depositRequired: deposit ? parseFloat(deposit) : undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["job", job.id] });
      setEditing(false);
    },
  });

  const approveMutation = useMutation({
    mutationFn: () => axios.patch(`/api/quotes/${quote!.id}`, { status: "APPROVED", approvedBy: "Customer", approvalMethod: "verbal" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["job", job.id] }),
  });

  const declineMutation = useMutation({
    mutationFn: () => axios.patch(`/api/quotes/${quote!.id}`, { status: "DECLINED" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["job", job.id] }),
  });

  const sendMutation = useMutation({
    mutationFn: () => axios.post(`/api/quotes/${quote!.id}/send`),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["job", job.id] });
      const approvalUrl: string | undefined = res.data.approvalUrl;
      if (!approvalUrl) return;
      navigator.clipboard?.writeText(approvalUrl).catch(() => null);

      const via = [res.data.emailSent && "email", res.data.smsSent && "text"].filter(Boolean).join(" and ");
      if (via) {
        setDelivery(null);
        toast(`Quote sent by ${via}. Approval link copied to your clipboard.`);
      } else {
        // Keep the link on screen instead of flashing a long error toast.
        setDelivery({ approvalUrl, emailStatus: res.data.emailStatus, smsStatus: res.data.smsStatus });
      }
    },
  });

  const saveEmailMutation = useMutation({
    mutationFn: (email: string) => axios.patch(`/api/customers/${job.customerId}`, { email }),
    onSuccess: () => {
      setEmailDraft("");
      toast("Customer email saved — resending the quote");
      queryClient.invalidateQueries({ queryKey: ["job", job.id] });
      sendMutation.mutate();
    },
    onError: (e) => toast.error(
      (e as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not save the customer's email",
    ),
  });

  const quoteTaxesLabor = !!quote?.lineItems?.some((li) => li.taxable && li.type !== "PART");
  const taxLabel = (labTax: boolean) => (labTax ? "parts & labor" : "parts only");

  if (quote && !editing) {
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">{quote.quoteNumber}</CardTitle>
            <span className={`text-xs rounded-md px-2 py-0.5 font-medium ${
              quote.status === "APPROVED" ? "bg-green-100 text-green-700" :
              quote.status === "DECLINED" ? "bg-red-100 text-red-700" :
              quote.status === "SENT" ? "bg-blue-100 text-blue-700" :
              "bg-gray-100 text-gray-700"
            }`}>{quote.status}</span>
          </div>
          <div className="flex gap-2">
            {(quote.status === "DRAFT" || quote.status === "SENT") && (
              <Button size="sm" variant="outline" onClick={() => sendMutation.mutate()} disabled={sendMutation.isPending}>
                <Send className="h-4 w-4 mr-1" /> {quote.status === "SENT" ? "Resend" : "Send"}
              </Button>
            )}
            {(quote.status === "DRAFT" || quote.status === "SENT") && (
              <>
                <Button size="sm" variant="outline" className="text-green-600" onClick={() => approveMutation.mutate()}>
                  <CheckCircle className="h-4 w-4 mr-1" /> Approve
                </Button>
                <Button size="sm" variant="outline" className="text-red-600" onClick={() => declineMutation.mutate()}>
                  <XCircle className="h-4 w-4 mr-1" /> Decline
                </Button>
              </>
            )}
            {quote.status !== "APPROVED" && quote.status !== "CONVERTED" && (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {delivery && (
            <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
              <p className="text-sm font-semibold text-amber-900">Saved as SENT — not delivered automatically</p>
              <p className="text-xs text-amber-800">
                The quote is saved and the approval link works, but {deliveryReason}. Copy the link below or text it to the
                customer. Add their email in Customers and press Send again to deliver it automatically next time.
              </p>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={delivery.approvalUrl}
                  className="h-8 text-xs"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard?.writeText(delivery.approvalUrl).catch(() => null);
                    toast("Approval link copied");
                  }}
                >
                  Copy
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a href={delivery.approvalUrl} target="_blank" rel="noreferrer">Open</a>
                </Button>
              </div>
              {delivery.emailStatus === "no_contact" && (
                <div className="flex items-center gap-2">
                  <Input
                    type="email"
                    placeholder="customer@email.com"
                    value={emailDraft}
                    onChange={(e) => setEmailDraft(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!emailDraft.trim() || saveEmailMutation.isPending}
                    onClick={() => saveEmailMutation.mutate(emailDraft.trim())}
                  >
                    {saveEmailMutation.isPending ? "Saving..." : "Save email & send"}
                  </Button>
                </div>
              )}
            </div>
          )}
          <div className="space-y-1">
            {quote.lineItems.map((li, i) => (
              <div key={i} className="flex justify-between text-sm py-1 border-b last:border-0">
                <div>
                  <span className="font-medium">{li.description}</span>
                  <span className="text-gray-400 text-xs ml-2">{li.type}</span>
                </div>
                <span>{formatCurrency(li.total)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-1 text-sm">
            <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{formatCurrency(quote.subtotal)}</span></div>
            {Number(quote.taxAmount) > 0 && (
              <div className="flex justify-between text-gray-600"><span>Sales tax ({taxLabel(quoteTaxesLabor)}, {Number(quote.taxRate)}%)</span><span>{formatCurrency(quote.taxAmount)}</span></div>
            )}
            <div className="flex justify-between font-bold text-base border-t pt-2 mt-2">
              <span>Total</span><span>{formatCurrency(quote.totalAmount)}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-base">{quote ? "Edit Quote" : "Build Quote"}</CardTitle>
        {quote && <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancel</Button>}
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Line Items */}
        <div className="space-y-2">
          {items.map((item, i) => (
            <div key={i} className="grid grid-cols-6 sm:grid-cols-12 gap-2 items-end">
              <div className="col-span-2">
                <Select value={item.type} onValueChange={(v) => updateItem(i, "type", v)}>
                  <SelectTrigger className="text-xs h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LINE_ITEM_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-4">
                <Input
                  className="h-8 text-sm"
                  placeholder="Description"
                  value={item.description}
                  onChange={(e) => updateItem(i, "description", e.target.value)}
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <Input
                  className="h-8 text-sm"
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="Qty"
                  value={item.quantity}
                  onChange={(e) => updateItem(i, "quantity", parseFloat(e.target.value) || 0)}
                />
              </div>
              <div className="col-span-2">
                <Input
                  className="h-8 text-sm"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Unit $"
                  value={item.unitPrice}
                  onChange={(e) => updateItem(i, "unitPrice", parseFloat(e.target.value) || 0)}
                />
              </div>
              {MARKUP_TYPES.includes(item.type) ? (
                <div className="col-span-2 sm:col-span-1">
                  <Input
                    className="h-8 text-sm"
                    type="number"
                    min="0"
                    placeholder="Markup%"
                    title={`Parts markup (shop default: ${defaultPartsMarkup}%)`}
                    value={item.markup || ""}
                    onChange={(e) => updateItem(i, "markup", parseFloat(e.target.value) || 0)}
                  />
                </div>
              ) : null}
              <div className="col-span-4 sm:col-span-1 text-right text-sm font-medium py-1 whitespace-nowrap">
                {formatCurrency(item.total)}
              </div>
              <div className="col-span-2 sm:col-span-1 flex justify-end">
                <Button aria-label="Delete" variant="ghost" size="icon" className="h-8 w-8 text-red-500" onClick={() => removeItem(i)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={addItem}>
            <Plus className="h-4 w-4 mr-1" /> Add Line Item
          </Button>
          <Button
            variant="outline" size="sm"
            onClick={() => setShowPartsSearch(true)}
            className="border-green-300 text-green-700 hover:bg-green-50"
          >
            <ShoppingCart className="h-4 w-4 mr-1" /> Find Parts
          </Button>
          <Button
            variant="outline" size="sm"
            onClick={runAiEstimate}
            disabled={aiLoading}
            className="border-blue-300 text-blue-700 hover:bg-blue-50"
          >
            {aiLoading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Brain className="h-4 w-4 mr-1" />}
            AI Smart Estimate
          </Button>
          {aiError && <p className="text-xs text-red-600 self-center">{aiError}</p>}
        </div>

        {/* Totals */}
        <div className="border-t pt-4 space-y-2">
          <div className="flex items-center gap-4 justify-end">
            <Label className="text-sm">Sales tax ({taxLabel(laborTaxable)})</Label>
            <span className="text-sm font-medium">{taxRate}%</span>
          </div>
          <p className="text-xs text-gray-500 text-right">
            Rate comes from Shops &amp; Locations. {laborTaxable ? "Labor and parts are taxed." : "Labor is not taxed."}
          </p>
          <div className="flex items-center gap-4 justify-end">
            <Label htmlFor="quote-deposit" className="text-sm">Deposit required ($)</Label>
            <Input
              id="quote-deposit"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              className="w-28 h-8 text-sm"
              value={deposit}
              placeholder="None"
              onChange={(e) => setDeposit(e.target.value)}
            />
          </div>
          <div className="text-sm space-y-1 text-right">
            <div className="flex justify-end gap-8"><span className="text-gray-500">Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
            {taxAmount > 0 && <div className="flex justify-end gap-8"><span className="text-gray-500">Sales tax ({taxLabel(laborTaxable)}, {taxRate}%)</span><span>{formatCurrency(taxAmount)}</span></div>}
            <div className="flex justify-end gap-8 font-bold text-base border-t pt-2"><span>Total</span><span>{formatCurrency(total)}</span></div>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Notes (visible to customer)</Label>
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Additional notes for customer..." />
        </div>

        {saveMutation.isError && (
          <p className="text-sm text-red-600">Failed to save quote. Please check all fields.</p>
        )}

        <div className="flex justify-end">
          <Button
            onClick={() => saveMutation.mutate()}
            disabled={items.every(i => !i.description) || saveMutation.isPending}
          >
            {saveMutation.isPending ? "Saving..." : quote ? "Update Quote" : "Save Quote"}
          </Button>
        </div>
      </CardContent>

      <PartsCatalogDialog
        open={showPartsSearch}
        onOpenChange={setShowPartsSearch}
        vehicle={job.vehicle ?? null}
        defaultMarkup={defaultPartsMarkup}
        onAdd={addPartsFromCatalog}
      />
    </Card>
  );
}
