import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, sessionFromCookie } from "@/lib/auth/session";
import { expenseWhere, expensesToCsv, parseExpenseFilters } from "@/lib/expenses";

export const dynamic = "force-dynamic";

/** Every expense matching the list filters, as CSV. */
export async function GET(request: NextRequest) {
    if (!(await sessionFromCookie(request.cookies.get(SESSION_COOKIE)?.value))) {
        return new NextResponse("Unauthorized", { status: 401 });
    }

    const filters = parseExpenseFilters(Object.fromEntries(request.nextUrl.searchParams));
    const expenses = await prisma.expense.findMany({
        where: expenseWhere(filters),
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: {
            category: { select: { name: true } },
            bankAccount: { select: { bankName: true, accountNumberMasked: true } },
            receipt: { select: { id: true } },
        },
    });

    const csv = expensesToCsv(
        expenses.map((e) => ({
            date: e.date,
            category: e.category.name,
            description: e.description,
            vendor: e.vendor,
            paymentMethod: e.paymentMethod,
            bankAccount: e.bankAccount ? `${e.bankAccount.bankName} ${e.bankAccount.accountNumberMasked}` : null,
            reference: e.reference,
            amount: Number(e.amount),
            taxRate: e.taxRate === null ? null : Number(e.taxRate),
            taxAmount: Number(e.taxAmount),
            vendorTaxNumber: e.vendorTaxNumber,
            isPettyCash: e.isPettyCash,
            notes: e.notes,
            hasReceipt: Boolean(e.receipt),
        }))
    );

    return new NextResponse(csv, {
        headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="expenses-${filters.period.from}-to-${filters.period.to}.csv"`,
            "Cache-Control": "private, no-store",
        },
    });
}
