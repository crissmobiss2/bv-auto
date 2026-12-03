"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toaster";
import { SUPPLIER_CATEGORIES, type Supplier, type SupplierCategory } from "@/lib/suppliers";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Store,
  Trash2,
} from "lucide-react";

type Vendor = {
  id: string;
  name: string;
  accountNum?: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  notes?: string | null;
};

type DirectoryEntry = Supplier & { vendor: Vendor | null };

type DirectoryResponse = {
  catalog: { liveCatalog: boolean; liveProvider: string; estimates: boolean };
  suppliers: DirectoryEntry[];
};

type VendorForm = {
  id?: string;
  slug?: string;
  name: string;
  accountNum: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  website: string;
};

const EMPTY_FORM: VendorForm = {
  name: "",
  accountNum: "",
  contactName: "",
  phone: "",
  email: "",
  notes: "",
  website: "",
};

const CATEGORY_LABELS = Object.fromEntries(SUPPLIER_CATEGORIES.map((c) => [c.id, c.label])) as Record<SupplierCategory, string>;

function errorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: string } | undefined;
    return data?.error || error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong";
}

export default function VendorsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<SupplierCategory | "all">("all");
  const [form, setForm] = useState<VendorForm | null>(null);

  const { data: vendorsResponse } = useQuery({
    queryKey: ["vendors"],
    queryFn: () => axios.get("/api/vendors").then((r) => r.data),
  });
  const vendors: Vendor[] = Array.isArray(vendorsResponse) ? vendorsResponse : [];

  const { data: directory, isLoading: directoryLoading } = useQuery<DirectoryResponse>({
    queryKey: ["suppliers"],
    queryFn: () => axios.get("/api/suppliers").then((r) => r.data),
  });

  const suppliers = useMemo(() => directory?.suppliers ?? [], [directory]);
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (category !== "all" && s.category !== category) return false;
      if (!needle) return true;
      return [s.name, s.notes ?? "", ...s.aliases].some((value) => value.toLowerCase().includes(needle));
    });
  }, [suppliers, search, category]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["vendors"] });
    queryClient.invalidateQueries({ queryKey: ["suppliers"] });
  };

  const saveMutation = useMutation<unknown, unknown, VendorForm>({
    mutationFn: async (payload: VendorForm) => {
      if (payload.id) {
        const res = await axios.patch(`/api/vendors/${payload.id}`, {
          name: payload.name,
          contactName: payload.contactName,
          phone: payload.phone,
          email: payload.email,
          accountNum: payload.accountNum,
          website: payload.website,
          notes: payload.notes,
        });
        return res.data;
      }
      if (payload.slug) {
        const res = await axios.post("/api/suppliers", {
          slug: payload.slug,
          accountNum: payload.accountNum,
          contactName: payload.contactName,
          phone: payload.phone,
          email: payload.email,
          notes: payload.notes,
        });
        return res.data;
      }
      const res = await axios.post("/api/vendors", {
        name: payload.name,
        contactName: payload.contactName,
        phone: payload.phone,
        email: payload.email,
        accountNum: payload.accountNum,
        website: payload.website,
        notes: payload.notes,
      });
      return res.data;
    },
    onSuccess: (_res, payload) => {
      invalidate();
      setForm(null);
      toast(payload.id ? `${payload.name} updated` : `${payload.name} added`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => axios.delete(`/api/vendors/${id}`),
    onSuccess: () => {
      invalidate();
      toast("Vendor removed");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const openDirectoryEntry = (supplier: DirectoryEntry) => {
    if (supplier.vendor) {
      openEdit(supplier.vendor);
      return;
    }
    setForm({ ...EMPTY_FORM, slug: supplier.slug, name: supplier.name, website: supplier.portalUrl ?? "" });
  };

  const openEdit = (vendor: Vendor) => {
    setForm({
      id: vendor.id,
      name: vendor.name,
      accountNum: vendor.accountNum ?? "",
      contactName: vendor.contactName ?? "",
      phone: vendor.phone ?? "",
      email: vendor.email ?? "",
      notes: vendor.notes ?? "",
      website: vendor.website ?? "",
    });
  };

  const set = (key: keyof VendorForm, value: string) => setForm((current) => (current ? { ...current, [key]: value } : current));

  const liveCatalog = directory?.catalog.liveCatalog ?? false;
  const catalogLabel = liveCatalog ? `${directory?.catalog.liveProvider} connected` : "Not connected";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Store className="h-6 w-6 text-green-600" /> Parts Vendors
          </h1>
          <p className="text-sm text-gray-500">
            Add the stores you buy from — no API key needed. Account numbers and portal links stay with the vendor record.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/parts">Back to Parts</Link>
          </Button>
          <Button onClick={() => setForm({ ...EMPTY_FORM })}>
            <Plus className="h-4 w-4 mr-2" /> Custom vendor
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-4 flex flex-wrap items-start gap-3">
          <div className={`p-2 rounded-lg ${liveCatalog ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>
            {liveCatalog ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
          </div>
          <div className="flex-1 min-w-[240px]">
            <p className="text-sm font-semibold text-gray-900">Live parts catalog: {catalogLabel}</p>
            <p className="text-xs text-gray-500 mt-1">
              Adding a vendor only saves their name, account number and ordering link — it works today. Live pricing and stock
              in Parts Search needs a PartsTech API key (PARTSTECH_API_KEY). Without it the search falls back to AI estimates
              and labels them as such.
            </p>
          </div>
          <Link href="/parts-search" className="text-xs text-blue-600 hover:underline whitespace-nowrap">
            Open Parts Search →
          </Link>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Your vendors ({vendors.length})</h2>
        </div>
        {vendors.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-sm text-gray-500">
              No vendors yet. Pick a supplier from the directory below, or add a local store with <b>Custom vendor</b>.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {vendors.map((vendor) => (
              <Card key={vendor.id}>
                <CardContent className="p-4 text-sm space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-base">{vendor.name}</p>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => openEdit(vendor)} className="text-gray-400 hover:text-blue-600 p-1" aria-label={`Edit ${vendor.name}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Remove vendor ${vendor.name}?`)) deleteMutation.mutate(vendor.id);
                        }}
                        className="text-gray-400 hover:text-red-600 p-1"
                        aria-label={`Remove ${vendor.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {vendor.contactName && <p className="text-gray-600">{vendor.contactName}</p>}
                  {vendor.phone && (
                    <a href={`tel:${vendor.phone}`} className="text-blue-600 block">
                      {vendor.phone}
                    </a>
                  )}
                  {vendor.email && <p className="text-gray-500">{vendor.email}</p>}
                  {vendor.accountNum && <p className="text-gray-400 text-xs">Acct: {vendor.accountNum}</p>}
                  {vendor.website && /^https?:\/\//i.test(vendor.website) && (
                    <a href={vendor.website} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-xs inline-flex items-center gap-1">
                      Ordering portal <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {vendor.notes && <p className="text-xs text-gray-500 line-clamp-3">{vendor.notes}</p>}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-900">US supplier directory</h2>
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-gray-400 absolute left-2.5 top-2.5" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search AutoZone, NAPA, Worldpac..." className="pl-8" />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={`text-xs rounded-full border px-3 py-1 ${category === "all" ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 hover:bg-gray-50"}`}
          >
            All ({suppliers.length})
          </button>
          {SUPPLIER_CATEGORIES.map((c) => {
            const count = suppliers.filter((s) => s.category === c.id).length;
            if (!count) return null;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                title={c.hint}
                className={`text-xs rounded-full border px-3 py-1 ${category === c.id ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-600 hover:bg-gray-50"}`}
              >
                {c.label} ({count})
              </button>
            );
          })}
        </div>

        {directoryLoading ? (
          <div className="p-8 text-center text-gray-400">
            <Loader2 className="h-6 w-6 mx-auto animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-sm text-gray-500">
              No supplier matches “{search}”. Add it as a <b>Custom vendor</b> — any store can be a vendor.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map((supplier) => (
              <Card key={supplier.slug} className={supplier.vendor ? "border-green-200 bg-green-50/30" : undefined}>
                <CardContent className="p-4 text-sm space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-base">{supplier.name}</p>
                      <Badge className="text-[10px] mt-1 bg-gray-100 text-gray-700">{CATEGORY_LABELS[supplier.category]}</Badge>
                    </div>
                    {supplier.vendor ? (
                      <Badge className="text-[10px] bg-green-100 text-green-800 border-green-200">
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Added
                      </Badge>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => openDirectoryEntry(supplier)}>
                        <Plus className="h-3 w-3 mr-1" /> Add
                      </Button>
                    )}
                  </div>
                  {supplier.notes && <p className="text-xs text-gray-500">{supplier.notes}</p>}
                  <div className="flex items-center gap-3 text-xs">
                    {supplier.portalUrl && (
                      <a href={supplier.portalUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1">
                        Ordering portal <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {supplier.vendor && (
                      <button type="button" onClick={() => openDirectoryEntry(supplier)} className="text-gray-600 hover:underline">
                        Manage
                      </button>
                    )}
                    {supplier.vendor?.accountNum && <span className="text-gray-400">Acct: {supplier.vendor.accountNum}</span>}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <p className="text-xs text-gray-400 flex items-center gap-1.5">
        <KeyRound className="h-3 w-3" /> Never enter supplier website passwords here. Store the shop account number only and sign
        in to the supplier&apos;s portal directly.
      </p>

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? `Edit ${form.name}` : form?.slug ? `Add ${form.name}` : "Add vendor"}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label>Name *</Label>
                <Input value={form.name} onChange={(e) => set("name", e.target.value)} disabled={Boolean(form.slug)} />
              </div>
              <div className="space-y-2">
                <Label>Account #</Label>
                <Input value={form.accountNum} onChange={(e) => set("accountNum", e.target.value)} placeholder="Commercial account number" />
              </div>
              <div className="space-y-2">
                <Label>Contact name</Label>
                <Input value={form.contactName} onChange={(e) => set("contactName", e.target.value)} placeholder="Counter person" />
              </div>
              <div className="space-y-2">
                <Label>Phone</Label>
                <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="(360) 555-0100" />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="parts@store.com" />
              </div>
              <div className="space-y-2 col-span-2">
                <Label>Ordering portal</Label>
                <Input value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://..." disabled={Boolean(form.slug) && !form.id} />
              </div>
              <div className="space-y-2 col-span-2">
                <Label>Notes</Label>
                <Input value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Delivery times, return policy, rep name..." />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => form && saveMutation.mutate(form)}
              disabled={!form?.name.trim() || saveMutation.isPending}
            >
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Package className="h-4 w-4 mr-2" />}
              {form?.id ? "Save vendor" : "Add vendor"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
