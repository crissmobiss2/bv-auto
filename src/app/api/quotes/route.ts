import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, apiError, apiSuccess, logAudit } from "@/lib/api-helpers";
import { generateQuoteNumber, calculateLineItemTotal, withUniqueRetry } from "@/lib/utils";
import { DEFAULT_TAX_RATE_PERCENT, isTaxableLineItem } from "@/lib/tax";
import { getShopTaxPolicy } from "@/lib/shop";
import { z } from "zod";
import { AuditAction, LineItemType } from "@prisma/client";

const lineItemSchema = z.object({
  type: z.nativeEnum(LineItemType).default("LABOR"),
  sortOrder: z.number().default(0),
  description: z.string().min(1),
  partNumber: z.string().optional(),
  quantity: z.number().positive().default(1),
  unitPrice: z.number().min(0),
  markup: z.number().optional(),
  discount: z.number().optional(),
  taxable: z.boolean().default(false),
  notes: z.string().optional(),
});

const createSchema = z.object({
  jobId: z.string(),
  customerId: z.string(),
  title: z.string().optional(),
  notes: z.string().optional(),
  internalNotes: z.string().optional(),
  validUntil: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Invalid validUntil").optional(),
  taxRate: z.number().min(0).max(30).default(DEFAULT_TAX_RATE_PERCENT),
  depositRequired: z.number().min(0).optional(),
  lineItems: z.array(lineItemSchema).default([]),
});

export async function GET(req: NextRequest) {
  const { error } = await requireAuth();
  if (error) return error;

  const { searchParams } = req.nextUrl;
  const jobId = searchParams.get("jobId");
  const customerId = searchParams.get("customerId");
  const status = searchParams.get("status");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "25") || 25));
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {};
  if (jobId) where.jobId = jobId;
  if (customerId) where.customerId = customerId;
  if (status) where.status = status;

  const [quotes, total] = await Promise.all([
    prisma.quote.findMany({
      where,
      include: {
        customer: { select: { id: true, firstName: true, lastName: true } },
        job: { include: { vehicle: { select: { year: true, make: true, model: true } } } },
        lineItems: { orderBy: { sortOrder: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.quote.count({ where }),
  ]);

  return apiSuccess({ quotes, total, page, limit });
}

export async function POST(req: NextRequest) {
  const { error, session } = await requireAuth();
  if (error) return error;

  const body = await req.json();
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return apiError(parsed.error.issues[0].message);

  // Check job exists and that the customer on the quote is the job's customer.
  const job = await prisma.job.findUnique({ where: { id: parsed.data.jobId } });
  if (!job) return apiError("Job not found", 404);
  if (job.customerId !== parsed.data.customerId) {
    return apiError("Quote customer does not match the job customer", 400);
  }

  // Check no existing quote for this job
  const existing = await prisma.quote.findUnique({ where: { jobId: parsed.data.jobId } });
  if (existing) return apiError("Quote already exists for this job");

  // Calculate totals
  const { laborTaxable } = await getShopTaxPolicy();
  const lineItemsWithTotals = parsed.data.lineItems.map((li) => ({
    ...li,
    // The shop's tax policy decides whether labor is taxed; never trust a client flag.
    taxable: isTaxableLineItem(li.type, laborTaxable),
    total: calculateLineItemTotal(li.quantity, li.unitPrice, li.markup, li.discount),
  }));

  const subtotal = lineItemsWithTotals
    .filter((li) => li.type !== "TAX" && li.type !== "DISCOUNT")
    .reduce((sum, li) => sum + li.total, 0);

  const taxableAmount = lineItemsWithTotals
    .filter((li) => li.taxable && li.type !== "TAX")
    .reduce((sum, li) => sum + li.total, 0);

  const taxAmount = Math.round(taxableAmount * (parsed.data.taxRate / 100) * 100) / 100;
  const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;
  if ((parsed.data.depositRequired ?? 0) > totalAmount) {
    return apiError("Deposit must be between 0 and the quote total", 400);
  }

  const quote = await withUniqueRetry(() => prisma.quote.create({
    data: {
      quoteNumber: generateQuoteNumber(),
      jobId: parsed.data.jobId,
      customerId: parsed.data.customerId,
      createdById: session!.user.id,
      title: parsed.data.title,
      notes: parsed.data.notes,
      internalNotes: parsed.data.internalNotes,
      validUntil: parsed.data.validUntil ? new Date(parsed.data.validUntil) : undefined,
      taxRate: parsed.data.taxRate,
      taxAmount,
      subtotal,
      totalAmount,
      depositRequired: parsed.data.depositRequired,
      lineItems: {
        create: lineItemsWithTotals.map((li) => ({
          type: li.type,
          sortOrder: li.sortOrder,
          description: li.description,
          partNumber: li.partNumber,
          quantity: li.quantity,
          unitPrice: li.unitPrice,
          markup: li.markup,
          discount: li.discount,
          taxable: li.taxable,
          total: li.total,
          notes: li.notes,
        })),
      },
    },
    include: { lineItems: true },
  }));

  // Update job status to PENDING_APPROVAL
  await prisma.job.update({
    where: { id: parsed.data.jobId },
    data: { status: "PENDING_APPROVAL" },
  });

  await logAudit(session!.user.id, AuditAction.CREATE, "Quote", quote.id, null, quote);

  return apiSuccess(quote, 201);
}
