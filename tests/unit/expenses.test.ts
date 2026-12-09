import { describe, expect, it } from "vitest";
import { expenseFilterParams, expenseWhere, expensesToCsv, parseExpenseFilters, rateFromTax, taxIncluded } from "@/lib/expenses";

describe("expense list filters", () => {
    it("reads the URL and ignores values it does not know", () => {
        const filters = parseExpenseFilters(
            { from: "2026-11-01", to: "2026-11-30", method: "BITCOIN", tax: "maybe", category: "c1", q: "  diesel ", page: "-3" },
            "2026-12-07"
        );
        expect(filters).toEqual({
            period: { from: "2026-11-01", to: "2026-11-30" },
            categoryId: "c1",
            method: null,
            tax: null,
            search: "diesel",
            page: 1,
        });
    });

    it("writes the filters back without defaults", () => {
        const filters = parseExpenseFilters({ method: "PETTY_CASH", tax: "with", page: "2" }, "2026-12-07");
        expect(expenseFilterParams(filters).toString()).toBe("from=2026-12-01&to=2026-12-31&method=PETTY_CASH&tax=with&page=2");
        expect(expenseFilterParams(filters, { page: 1, method: null, tax: null }).toString()).toBe("from=2026-12-01&to=2026-12-31");
    });

    it("treats petty cash as cash taken from the box, and filters on sales tax", () => {
        const where = (params: Record<string, string>) => expenseWhere(parseExpenseFilters(params, "2026-12-07"));
        expect(where({ method: "PETTY_CASH" })).toMatchObject({ isPettyCash: true });
        expect(where({ method: "PETTY_CASH" }).paymentMethod).toBeUndefined();
        expect(where({ method: "CASH" })).toMatchObject({ paymentMethod: "CASH" });
        expect(where({ tax: "with" })).toMatchObject({ taxRate: { not: null } });
        expect(where({ tax: "without" })).toMatchObject({ taxRate: null });
    });
});

describe("sales tax in a bill", () => {
    it("finds the tax inside a total that includes it", () => {
        expect(taxIncluded(11800, 18)).toBe(1800);
        expect(taxIncluded(1000, 18)).toBe(152.54);
        expect(taxIncluded(1000, 0)).toBe(0);
        expect(taxIncluded(0, 18)).toBe(0);
    });

    it("works out the rate from a bill's total and tax, snapping rounded tax to a whole percent", () => {
        expect(rateFromTax(11800, 1800)).toBe(18);
        expect(rateFromTax(1000, 152)).toBe(18);
        expect(rateFromTax(10500, 500)).toBe(5);
        expect(rateFromTax(1170, 170)).toBe(17);
        expect(rateFromTax(1000, 0)).toBeNull();
        expect(rateFromTax(1000, 1000)).toBeNull();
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
        taxRate: null,
        taxAmount: 0,
        vendorTaxNumber: null,
        isPettyCash: false,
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

    it("splits a sales tax bill into cost and tax, and marks petty cash", () => {
        const csv = expensesToCsv([
            { ...row, description: "Printing ink", notes: null, vendor: "Demo Inks", paymentMethod: "CASH", bankAccount: null, amount: 11800, taxRate: 18, taxAmount: 1800, vendorTaxNumber: "1234567-8", isPettyCash: true },
        ]);
        const [header, line] = csv.replace("﻿", "").split("\r\n");
        const cells = Object.fromEntries(header.split(",").map((name, i) => [name, line.split(",")[i]]));
        expect(cells["Amount excl. sales tax (PKR)"]).toBe("10000.00");
        expect(cells["Sales tax rate (%)"]).toBe("18");
        expect(cells["Sales tax (PKR)"]).toBe("1800.00");
        expect(cells["Amount (PKR)"]).toBe("11800.00");
        expect(cells["Payee NTN/STRN"]).toBe("1234567-8");
        expect(cells["Petty cash"]).toBe("Yes");
    });

    it("defuses spreadsheet formulas", () => {
        const line = expensesToCsv([row]).split("\r\n")[1];
        expect(line).toContain(`"'=HYPERLINK(""http://x"")"`);
    });
});
