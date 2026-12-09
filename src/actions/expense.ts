"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { extractDataFromReceipt } from "@/lib/ai/receipt-extractor";
import { MAX_UPLOAD_BYTES, SUPPORTED_MIME_TYPES } from "@/lib/uploads";
import { roundMoney } from "@/lib/finance";
import { isIsoDate } from "@/lib/periods";
import { EXPENSES_PAGE_SIZE, PAYMENT_METHODS, expenseWhere, rateFromTax, taxIncluded, type ExpenseFilters } from "@/lib/expenses";

const optionalText = (max: number) =>
    z
        .string()
        .trim()
        .max(max, `Keep this under ${max} characters`)
        .optional()
        .transform((value) => value || null);

const ExpenseSchema = z.object({
    date: z.string().refine(isIsoDate, "Enter a valid date"),
    description: z.string().trim().min(1, "Enter what the money was spent on").max(200, "Keep the description under 200 characters"),
    amount: z.coerce.number().positive("Amount must be greater than 0").max(1_000_000_000, "Amount is too large"),
    categoryId: z.string().trim().min(1, "Choose a category"),
    vendor: optionalText(120),
    paymentMethod: z.enum(PAYMENT_METHODS),
    bankAccountId: z.string().optional().transform((value) => value || null),
    reference: optionalText(100),
    notes: optionalText(1000),
    hasSalesTax: z.boolean(),
    taxRate: z.coerce
        .number({ message: "Enter the sales tax rate" })
        .gt(0, "The sales tax rate must be more than 0%")
        .max(100, "The sales tax rate cannot be more than 100%")
        .optional(),
    taxAmount: z.coerce.number({ message: "Enter the sales tax amount" }).min(0, "Sales tax cannot be negative").optional(),
    vendorTaxNumber: optionalText(30),
    isPettyCash: z.boolean(),
});

export type ExpenseInput = z.input<typeof ExpenseSchema>;

class ExpenseError extends Error {}

function failureMessage(error: unknown, fallback: string): string {
    if (error instanceof z.ZodError) return error.issues[0].message;
    if (error instanceof ExpenseError) return error.message;
    console.error(fallback, error);
    return fallback;
}

function text(form: FormData, key: string): string | undefined {
    const value = form.get(key);
    return typeof value === "string" ? value : undefined;
}

/** A non-empty uploaded file, or null when none was chosen. */
function uploadedFile(form: FormData, key: string): File | null {
    const value = form.get(key);
    return value instanceof File && value.size > 0 ? value : null;
}

function checkReceiptFile(file: File) {
    if (!SUPPORTED_MIME_TYPES.has(file.type)) throw new ExpenseError("Attach a PDF or a JPEG, PNG, WebP or HEIC image");
    if (file.size > MAX_UPLOAD_BYTES) throw new ExpenseError("The receipt is larger than 14 MB");
}

function safeFileName(name: string): string {
    return name.replace(/[^\w.\- ]+/g, "_").slice(-120) || "receipt";
}

function revalidateExpenses() {
    revalidatePath("/expenses");
    revalidatePath("/");
}

export interface PossibleDuplicate {
    id: string;
    date: Date;
    description: string;
    vendor: string | null;
    amount: number;
}

export type SaveExpenseResult =
    | { success: true; data: { id: string } }
    | { success: false; error: string; duplicate?: PossibleDuplicate };

/**
 * Creates (id null) or updates an expense from the form.
 *
 * Fields: date (YYYY-MM-DD), description, amount (total paid, including any
 * sales tax), categoryId, vendor, paymentMethod, bankAccountId, reference,
 * notes; hasSalesTax=1 with taxRate, taxAmount (left blank to work it out
 * from the rate) and vendorTaxNumber for a sales tax bill; isPettyCash=1 for
 * cash paid from petty cash; receipt (file) to attach or replace the receipt,
 * removeReceipt=1 to drop it, allowDuplicate=1 to save even though an expense
 * with the same date and amount exists.
 */
export async function saveExpense(id: string | null, form: FormData): Promise<SaveExpenseResult> {
    try {
        const input = ExpenseSchema.parse({
            date: text(form, "date"),
            description: text(form, "description"),
            amount: text(form, "amount"),
            categoryId: text(form, "categoryId"),
            vendor: text(form, "vendor"),
            paymentMethod: text(form, "paymentMethod") || "CASH",
            bankAccountId: text(form, "bankAccountId"),
            reference: text(form, "reference"),
            notes: text(form, "notes"),
            hasSalesTax: text(form, "hasSalesTax") === "1",
            taxRate: text(form, "taxRate") || undefined,
            taxAmount: text(form, "taxAmount") || undefined,
            vendorTaxNumber: text(form, "vendorTaxNumber"),
            isPettyCash: text(form, "isPettyCash") === "1",
        });
        const receipt = uploadedFile(form, "receipt");
        if (receipt) checkReceiptFile(receipt);
        const removeReceipt = text(form, "removeReceipt") === "1";

        const existing = id ? await prisma.expense.findUnique({ where: { id } }) : null;
        if (id && !existing) throw new ExpenseError("This expense no longer exists");

        // A hidden category or bank account may stay on an old expense, but new entries need active ones
        const category = await prisma.expenseCategory.findUnique({ where: { id: input.categoryId } });
        if (!category || (!category.isActive && existing?.categoryId !== category.id)) {
            throw new ExpenseError("Choose a category from the list");
        }

        const bankAccountId = input.paymentMethod === "CASH" ? null : input.bankAccountId;
        if (bankAccountId) {
            const account = await prisma.bankAccount.findUnique({ where: { id: bankAccountId } });
            if (!account || (!account.isActive && existing?.bankAccountId !== account.id)) {
                throw new ExpenseError("Choose a bank account from the list");
            }
        }

        const amount = roundMoney(input.amount);

        // Sales tax is part of the total paid; without a figure from the bill it is worked out from the rate
        let taxRate: number | null = null;
        let taxAmount = 0;
        if (input.hasSalesTax) {
            if (input.taxRate === undefined) throw new ExpenseError("Enter the sales tax rate");
            taxRate = input.taxRate;
            taxAmount = input.taxAmount === undefined ? taxIncluded(amount, taxRate) : roundMoney(input.taxAmount);
            if (taxAmount >= amount) throw new ExpenseError("Sales tax must be less than the total paid");
        }
        const date = new Date(`${input.date}T00:00:00.000Z`);

        // The same receipt entered twice is the most common bookkeeping slip
        if (!existing && text(form, "allowDuplicate") !== "1") {
            const match = await prisma.expense.findFirst({
                where: {
                    date,
                    amount,
                    ...(input.vendor ? { OR: [{ vendor: null }, { vendor: { equals: input.vendor, mode: "insensitive" } }] } : {}),
                },
            });
            if (match) {
                return {
                    success: false,
                    error: "An expense with the same date and amount is already recorded",
                    duplicate: { id: match.id, date: match.date, description: match.description, vendor: match.vendor, amount: Number(match.amount) },
                };
            }
        }

        const data = {
            date,
            description: input.description,
            amount,
            categoryId: input.categoryId,
            vendor: input.vendor,
            paymentMethod: input.paymentMethod,
            bankAccountId,
            reference: input.reference,
            notes: input.notes,
            taxRate,
            taxAmount,
            vendorTaxNumber: input.hasSalesTax ? input.vendorTaxNumber : null,
            // Only cash can come out of the petty cash box
            isPettyCash: input.paymentMethod === "CASH" && input.isPettyCash,
        };
        const receiptData = receipt
            ? {
                  fileName: safeFileName(receipt.name),
                  mimeType: receipt.type,
                  size: receipt.size,
                  data: new Uint8Array(await receipt.arrayBuffer()),
              }
            : null;

        const saved = await prisma.$transaction(async (tx) => {
            const expense = existing
                ? await tx.expense.update({ where: { id: existing.id }, data })
                : await tx.expense.create({ data });
            if (receiptData) {
                await tx.expenseReceipt.upsert({
                    where: { expenseId: expense.id },
                    create: { expenseId: expense.id, ...receiptData },
                    update: { ...receiptData, createdAt: new Date() },
                });
            } else if (removeReceipt) {
                await tx.expenseReceipt.deleteMany({ where: { expenseId: expense.id } });
            }
            return expense;
        });

        revalidateExpenses();
        return { success: true, data: { id: saved.id } };
    } catch (error) {
        return { success: false, error: failureMessage(error, "Failed to save the expense") };
    }
}

// ============================================
// LIST
// ============================================
export async function getExpenses(filters: ExpenseFilters) {
    try {
        const where = expenseWhere(filters);
        const [rows, totals, taxed, petty, byCategory, categories] = await Promise.all([
            prisma.expense.findMany({
                where,
                orderBy: [{ date: "desc" }, { createdAt: "desc" }],
                skip: (filters.page - 1) * EXPENSES_PAGE_SIZE,
                take: EXPENSES_PAGE_SIZE,
                include: {
                    category: { select: { id: true, name: true, nameUrdu: true } },
                    bankAccount: { select: { bankName: true, accountNumberMasked: true } },
                    receipt: { select: { id: true } },
                },
            }),
            prisma.expense.aggregate({ where, _sum: { amount: true }, _count: true }),
            prisma.expense.aggregate({ where: { AND: [where, { taxRate: { not: null } }] }, _sum: { amount: true, taxAmount: true }, _count: true }),
            prisma.expense.aggregate({ where: { AND: [where, { isPettyCash: true }] }, _sum: { amount: true }, _count: true }),
            prisma.expense.groupBy({ by: ["categoryId"], where, _sum: { amount: true }, _count: true }),
            prisma.expenseCategory.findMany({ select: { id: true, name: true, nameUrdu: true } }),
        ]);

        const names = new Map(categories.map((c) => [c.id, c]));
        return {
            success: true as const,
            data: {
                expenses: rows.map((e) => ({
                    id: e.id,
                    date: e.date,
                    description: e.description,
                    amount: Number(e.amount),
                    taxRate: e.taxRate === null ? null : Number(e.taxRate),
                    taxAmount: Number(e.taxAmount),
                    vendor: e.vendor,
                    paymentMethod: e.paymentMethod,
                    isPettyCash: e.isPettyCash,
                    reference: e.reference,
                    notes: e.notes,
                    category: e.category,
                    bankAccount: e.bankAccount ? `${e.bankAccount.bankName} ${e.bankAccount.accountNumberMasked}` : null,
                    hasReceipt: Boolean(e.receipt),
                })),
                total: Number(totals._sum.amount ?? 0),
                count: totals._count,
                salesTax: {
                    tax: Number(taxed._sum.taxAmount ?? 0),
                    billed: Number(taxed._sum.amount ?? 0),
                    count: taxed._count,
                },
                pettyCash: { total: Number(petty._sum.amount ?? 0), count: petty._count },
                pageCount: Math.max(1, Math.ceil(totals._count / EXPENSES_PAGE_SIZE)),
                byCategory: byCategory
                    .map((g) => ({
                        categoryId: g.categoryId,
                        name: names.get(g.categoryId)?.name ?? "",
                        nameUrdu: names.get(g.categoryId)?.nameUrdu ?? null,
                        total: Number(g._sum.amount ?? 0),
                        count: g._count,
                    }))
                    .sort((a, b) => b.total - a.total),
            },
        };
    } catch (error) {
        return { success: false as const, error: failureMessage(error, "Failed to fetch expenses") };
    }
}

export async function getExpense(id: string) {
    try {
        const e = await prisma.expense.findUnique({
            where: { id },
            include: { receipt: { select: { fileName: true, mimeType: true, size: true } } },
        });
        if (!e) return { success: false as const, error: "Expense not found" };
        return {
            success: true as const,
            data: {
                id: e.id,
                date: e.date.toISOString().slice(0, 10),
                description: e.description,
                amount: Number(e.amount),
                taxRate: e.taxRate === null ? null : Number(e.taxRate),
                taxAmount: Number(e.taxAmount),
                vendorTaxNumber: e.vendorTaxNumber,
                isPettyCash: e.isPettyCash,
                categoryId: e.categoryId,
                vendor: e.vendor,
                paymentMethod: e.paymentMethod,
                bankAccountId: e.bankAccountId,
                reference: e.reference,
                notes: e.notes,
                receipt: e.receipt,
            },
        };
    } catch (error) {
        return { success: false as const, error: failureMessage(error, "Failed to load the expense") };
    }
}

/**
 * Choices for the expense form: active categories and bank accounts (plus the
 * ones already on the expense being edited) and payees used before.
 */
export async function getExpenseFormOptions(keep: { categoryId?: string | null; bankAccountId?: string | null } = {}) {
    const [categories, bankAccounts, vendors] = await Promise.all([
        prisma.expenseCategory.findMany({
            where: { OR: [{ isActive: true }, ...(keep.categoryId ? [{ id: keep.categoryId }] : [])] },
            orderBy: { name: "asc" },
            select: { id: true, name: true, nameUrdu: true },
        }),
        prisma.bankAccount.findMany({
            where: { OR: [{ isActive: true }, ...(keep.bankAccountId ? [{ id: keep.bankAccountId }] : [])] },
            orderBy: { bankName: "asc" },
            select: { id: true, bankName: true, accountNumberMasked: true },
        }),
        prisma.expense.findMany({
            where: { vendor: { not: null } },
            distinct: ["vendor"],
            orderBy: { date: "desc" },
            take: 200,
            select: { vendor: true },
        }),
    ]);
    return {
        categories,
        bankAccounts: bankAccounts.map((a) => ({ id: a.id, label: `${a.bankName} ${a.accountNumberMasked}` })),
        vendors: vendors.map((v) => v.vendor!).sort((a, b) => a.localeCompare(b)),
    };
}

// ============================================
// DELETE
// ============================================
export async function deleteExpense(id: string) {
    try {
        await prisma.expense.delete({ where: { id } });
        revalidateExpenses();
        return { success: true };
    } catch (error) {
        return { success: false, error: failureMessage(error, "Failed to delete expense") };
    }
}

// ============================================
// SCAN RECEIPT (AI Extraction)
// ============================================
export async function scanReceipt(formData: FormData) {
    const file = uploadedFile(formData, "file");
    if (!file) {
        return { success: false, error: "No file uploaded" };
    }
    if (!SUPPORTED_MIME_TYPES.has(file.type)) {
        return { success: false, error: "Upload a PDF or a JPEG, PNG, WebP or HEIC image" };
    }
    if (file.size > MAX_UPLOAD_BYTES) {
        return { success: false, error: "The file is larger than 14 MB" };
    }

    try {
        const buffer = Buffer.from(await file.arrayBuffer());
        const base64 = buffer.toString("base64");
        const categories = await prisma.expenseCategory.findMany({ where: { isActive: true }, select: { id: true, name: true } });

        const extracted = await extractDataFromReceipt(base64, file.type, categories.map((c) => c.name));

        if (!extracted) {
            return {
                success: false,
                error: "Could not extract data from receipt. Please try a clearer image.",
            };
        }

        const categoryId = categories.find((c) => c.name === extracted.category)?.id ?? null;
        return { success: true, data: { ...extracted, categoryId, taxRate: extracted.salesTax ? rateFromTax(extracted.amount, extracted.salesTax) : null } };
    } catch (error) {
        console.error("Scan Receipt Error:", error);
        return { success: false, error: "Failed to process receipt" };
    }
}
