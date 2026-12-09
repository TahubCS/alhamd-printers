import type { Prisma } from "@prisma/client";
import { roundMoney } from "@/lib/finance";
import { periodBounds, resolvePeriod, type Period } from "@/lib/periods";

export const PAYMENT_METHODS = ["CASH", "CHEQUE", "BANK_TRANSFER"] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number];

/** "Paid by" choices in the list filter: the payment methods, with petty cash as its own kind of cash. */
export const METHOD_FILTERS = ["CASH", "PETTY_CASH", "CHEQUE", "BANK_TRANSFER"] as const;
export type MethodFilter = (typeof METHOD_FILTERS)[number];

export const TAX_FILTERS = ["with", "without"] as const;
export type TaxFilter = (typeof TAX_FILTERS)[number];

export const EXPENSES_PAGE_SIZE = 50;
export const ACTIVITY_PAGE_SIZE = 50;

/** Standard sales tax rate in Pakistan, offered first on a sales tax bill. */
export const DEFAULT_SALES_TAX_RATE = 18;

/** Sales tax contained in a total that already includes it at this rate. */
export function taxIncluded(total: number, rate: number): number {
    if (!(total > 0) || !(rate > 0)) return 0;
    return roundMoney((total * rate) / (100 + rate));
}

/**
 * The rate a bill was taxed at, from its total and the tax printed on it.
 * Snaps to a whole percent when within half a percent, as bills round the tax.
 */
export function rateFromTax(total: number, tax: number): number | null {
    const net = total - tax;
    if (!(tax > 0) || !(net > 0)) return null;
    const rate = (tax / net) * 100;
    const whole = Math.round(rate);
    return Math.abs(rate - whole) <= 0.5 ? whole : Math.round(rate * 10) / 10;
}

export interface ExpenseFilters {
    period: Period;
    categoryId: string | null;
    method: MethodFilter | null;
    tax: TaxFilter | null;
    search: string | null;
    page: number;
}

type Params = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value;
}

/** Reads the list filters from the URL; anything invalid falls back to "all". */
export function parseExpenseFilters(params: Params, today?: string): ExpenseFilters {
    const method = single(params.method) ?? "";
    const tax = single(params.tax) ?? "";
    const page = Number.parseInt(single(params.page) ?? "", 10);
    return {
        period: resolvePeriod({ from: single(params.from), to: single(params.to) }, today),
        categoryId: single(params.category)?.trim() || null,
        method: (METHOD_FILTERS as readonly string[]).includes(method) ? (method as MethodFilter) : null,
        tax: (TAX_FILTERS as readonly string[]).includes(tax) ? (tax as TaxFilter) : null,
        search: single(params.q)?.trim().slice(0, 100) || null,
        page: Number.isFinite(page) && page > 1 ? page : 1,
    };
}

/** The filters as URL parameters, leaving out the defaults. */
export function expenseFilterParams(filters: ExpenseFilters, overrides: Partial<ExpenseFilters> = {}): URLSearchParams {
    const f = { ...filters, ...overrides };
    const params = new URLSearchParams({ from: f.period.from, to: f.period.to });
    if (f.categoryId) params.set("category", f.categoryId);
    if (f.method) params.set("method", f.method);
    if (f.tax) params.set("tax", f.tax);
    if (f.search) params.set("q", f.search);
    if (f.page > 1) params.set("page", String(f.page));
    return params;
}

export function expenseWhere(filters: ExpenseFilters): Prisma.ExpenseWhereInput {
    const where: Prisma.ExpenseWhereInput = { date: periodBounds(filters.period) };
    if (filters.categoryId) where.categoryId = filters.categoryId;
    if (filters.method === "PETTY_CASH") {
        where.isPettyCash = true;
    } else if (filters.method) {
        where.paymentMethod = filters.method;
    }
    if (filters.tax === "with") where.taxRate = { not: null };
    if (filters.tax === "without") where.taxRate = null;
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
    taxRate: number | null;
    taxAmount: number;
    vendorTaxNumber: string | null;
    isPettyCash: boolean;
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
    const header = [
        "Date",
        "Category",
        "Description",
        "Paid to",
        "Payee NTN/STRN",
        "Payment method",
        "Petty cash",
        "Bank account",
        "Reference",
        "Amount excl. sales tax (PKR)",
        "Sales tax rate (%)",
        "Sales tax (PKR)",
        "Amount (PKR)",
        "Notes",
        "Receipt",
    ];
    const lines = rows.map((r) =>
        [
            r.date.toISOString().slice(0, 10),
            r.category,
            r.description,
            r.vendor ?? "",
            r.vendorTaxNumber ?? "",
            METHOD_LABELS[r.paymentMethod],
            r.isPettyCash ? "Yes" : "No",
            r.bankAccount ?? "",
            r.reference ?? "",
            roundMoney(r.amount - r.taxAmount).toFixed(2),
            r.taxRate === null ? "" : String(r.taxRate),
            r.taxAmount.toFixed(2),
            r.amount.toFixed(2),
            r.notes ?? "",
            r.hasReceipt ? "Yes" : "No",
        ]
            .map(csvCell)
            .join(",")
    );
    return "﻿" + [header.join(","), ...lines].join("\r\n") + "\r\n";
}
