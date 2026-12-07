import type { Prisma } from "@prisma/client";
import { periodBounds, resolvePeriod, type Period } from "@/lib/periods";

export const PAYMENT_METHODS = ["CASH", "CHEQUE", "BANK_TRANSFER"] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number];

export const EXPENSES_PAGE_SIZE = 50;

export interface ExpenseFilters {
    period: Period;
    categoryId: string | null;
    paymentMethod: PaymentMethodValue | null;
    search: string | null;
    page: number;
}

type Params = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
}

/** Reads the list filters from the URL; anything invalid falls back to "all". */
export function parseExpenseFilters(params: Params, today?: string): ExpenseFilters {
    const method = single(params.method);
    const page = Number.parseInt(single(params.page) ?? "", 10);
    return {
        period: resolvePeriod({ from: single(params.from), to: single(params.to) }, today),
        categoryId: single(params.category)?.trim() || null,
        paymentMethod: (PAYMENT_METHODS as readonly string[]).includes(method ?? "") ? (method as PaymentMethodValue) : null,
        search: single(params.q)?.trim().slice(0, 100) || null,
        page: Number.isFinite(page) && page > 1 ? page : 1,
    };
}

/** The filters as URL parameters, leaving out the defaults. */
export function expenseFilterParams(filters: ExpenseFilters, overrides: Partial<ExpenseFilters> = {}): URLSearchParams {
    const f = { ...filters, ...overrides };
    const params = new URLSearchParams({ from: f.period.from, to: f.period.to });
    if (f.categoryId) params.set("category", f.categoryId);
    if (f.paymentMethod) params.set("method", f.paymentMethod);
    if (f.search) params.set("q", f.search);
    if (f.page > 1) params.set("page", String(f.page));
    return params;
}

export function expenseWhere(filters: ExpenseFilters): Prisma.ExpenseWhereInput {
    const where: Prisma.ExpenseWhereInput = { date: periodBounds(filters.period) };
    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.paymentMethod) where.paymentMethod = filters.paymentMethod;
    if (filters.search) {
        const contains = { contains: filters.search, mode: "insensitive" as const };
        where.OR = [{ description: contains }, { vendor: contains }, { reference: contains }, { notes: contains }];
    }
    return where;
}

export interface ExpenseCsvRow {
    date: Date;
    category: string;
    description: string;
    vendor: string | null;
    paymentMethod: PaymentMethodValue;
    bankAccount: string | null;
    reference: string | null;
    amount: number;
    notes: string | null;
    hasReceipt: boolean;
}

const METHOD_LABELS: Record<PaymentMethodValue, string> = { CASH: "Cash", CHEQUE: "Cheque", BANK_TRANSFER: "Bank transfer" };

function csvCell(value: string): string {
    // A leading =, +, - or @ would run as a formula when the file is opened in a spreadsheet
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV for an accountant or a spreadsheet. Starts with a byte-order mark so
 * Excel reads Urdu text as UTF-8.
 */
export function expensesToCsv(rows: ExpenseCsvRow[]): string {
    const header = ["Date", "Category", "Description", "Paid to", "Payment method", "Bank account", "Reference", "Amount (PKR)", "Notes", "Receipt"];
    const lines = rows.map((r) =>
        [
            r.date.toISOString().slice(0, 10),
            r.category,
            r.description,
            r.vendor ?? "",
            METHOD_LABELS[r.paymentMethod],
            r.bankAccount ?? "",
            r.reference ?? "",
            r.amount.toFixed(2),
            r.notes ?? "",
            r.hasReceipt ? "Yes" : "No",
        ]
            .map(csvCell)
            .join(",")
    );
    return "﻿" + [header.join(","), ...lines].join("\r\n") + "\r\n";
}
