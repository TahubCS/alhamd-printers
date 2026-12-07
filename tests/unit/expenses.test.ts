import { describe, expect, it } from "vitest";
import { expenseFilterParams, expensesToCsv, parseExpenseFilters } from "@/lib/expenses";

describe("expense list filters", () => {
    it("reads the URL and ignores values it does not know", () => {
        const filters = parseExpenseFilters({ from: "2026-11-01", to: "2026-11-30", method: "BITCOIN", category: "c1", q: "  diesel ", page: "-3" }, "2026-12-07");
        expect(filters).toEqual({
            period: { from: "2026-11-01", to: "2026-11-30" },
            categoryId: "c1",
            paymentMethod: null,
            search: "diesel",
            page: 1,
        });
    });

    it("writes the filters back without defaults", () => {
        const filters = parseExpenseFilters({ method: "CASH", page: "2" }, "2026-12-07");
        expect(expenseFilterParams(filters).toString()).toBe("from=2026-12-01&to=2026-12-31&method=CASH&page=2");
        expect(expenseFilterParams(filters, { page: 1, paymentMethod: null }).toString()).toBe("from=2026-12-01&to=2026-12-31");
    });
});

describe("expense CSV", () => {
    const row = {
        date: new Date("2026-11-05T00:00:00Z"),
        category: "Electricity & gas",
        description: 'Bill "November", main meter',
        vendor: "=HYPERLINK(\"http://x\")",
        paymentMethod: "BANK_TRANSFER" as const,
        bankAccount: "Demo Bank ****1234",
        reference: null,
        amount: 18450,
        notes: "بجلی کا بل",
        hasReceipt: true,
    };

    it("quotes commas and quotes, keeps Urdu, and starts with a BOM for Excel", () => {
        const csv = expensesToCsv([row]);
        expect(csv.startsWith("﻿Date,Category,")).toBe(true);
        const line = csv.split("\r\n")[1];
        expect(line).toContain('"Bill ""November"", main meter"');
        expect(line).toContain("18450.00");
        expect(line).toContain("بجلی کا بل");
        expect(line).toContain("Bank transfer");
        expect(line.endsWith(",Yes")).toBe(true);
    });

    it("defuses spreadsheet formulas", () => {
        const line = expensesToCsv([row]).split("\r\n")[1];
        expect(line).toContain(`"'=HYPERLINK(""http://x"")"`);
    });
});
