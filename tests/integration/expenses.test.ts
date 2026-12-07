import { beforeEach, describe, expect, it } from "vitest";
import { deleteExpense, getExpense, getExpenseFormOptions, getExpenses, saveExpense } from "@/actions/expense";
import {
    deleteExpenseCategory,
    getExpenseCategories,
    saveExpenseCategory,
    setExpenseCategoryActive,
} from "@/actions/expense-category";
import { parseExpenseFilters } from "@/lib/expenses";
import { hasTestDatabase, prisma, resetDatabase } from "./db";

function form(fields: Record<string, string | File>) {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
}

async function setup() {
    const utilities = (await saveExpenseCategory(null, { name: "Electricity & gas", nameUrdu: "بجلی و گیس" })).data!;
    const fuel = (await saveExpenseCategory(null, { name: "Fuel & generator" })).data!;
    const bank = await prisma.bankAccount.create({ data: { bankName: "Demo Bank", accountTitle: "Test", accountNumberMasked: "****1234" } });
    return { utilities, fuel, bank };
}

const base = (categoryId: string, extra: Record<string, string | File> = {}) =>
    form({ date: "2026-11-05", description: "Electricity bill", amount: "18450", categoryId, paymentMethod: "CASH", ...extra });

const november = (params: Record<string, string> = {}) => parseExpenseFilters({ from: "2026-11-01", to: "2026-11-30", ...params });

describe.skipIf(!hasTestDatabase)("expenses", () => {
    beforeEach(resetDatabase);

    it("validates on the server, not only in the form", async () => {
        const { utilities } = await setup();
        const cases: [Record<string, string>, RegExp][] = [
            [{ amount: "0" }, /greater than 0/],
            [{ amount: "-50" }, /greater than 0/],
            [{ description: "   " }, /what the money was spent on/],
            [{ date: "2026-02-30" }, /valid date/],
            [{ categoryId: "" }, /Choose a category/],
            [{ categoryId: "missing" }, /from the list/],
            [{ paymentMethod: "CRYPTO" }, /./],
        ];
        for (const [override, message] of cases) {
            const result = await saveExpense(null, base(utilities.id, override));
            expect(result.success, JSON.stringify(override)).toBe(false);
            if (!result.success) expect(result.error).toMatch(message);
        }
        expect(await prisma.expense.count()).toBe(0);
    });

    it("saves the details, stores the receipt and drops the bank account for cash", async () => {
        const { utilities, bank } = await setup();
        const receipt = new File([new Uint8Array([1, 2, 3, 4])], "bill nov?.png", { type: "image/png" });
        const saved = await saveExpense(
            null,
            base(utilities.id, {
                vendor: " Demo Electric ",
                paymentMethod: "BANK_TRANSFER",
                bankAccountId: bank.id,
                reference: "TRX-1",
                notes: "Paid early",
                receipt,
            })
        );
        expect(saved.success).toBe(true);
        const id = saved.success ? saved.data.id : "";

        const detail = (await getExpense(id)).data!;
        expect(detail).toMatchObject({
            date: "2026-11-05",
            amount: 18450,
            vendor: "Demo Electric",
            paymentMethod: "BANK_TRANSFER",
            bankAccountId: bank.id,
            reference: "TRX-1",
            receipt: { fileName: "bill nov_.png", mimeType: "image/png", size: 4 },
        });
        const stored = await prisma.expenseReceipt.findUniqueOrThrow({ where: { expenseId: id } });
        expect([...stored.data]).toEqual([1, 2, 3, 4]);

        // Switching to cash forgets the account; removeReceipt deletes the file
        const edited = await saveExpense(id, base(utilities.id, { paymentMethod: "CASH", bankAccountId: bank.id, removeReceipt: "1" }));
        expect(edited.success).toBe(true);
        expect((await getExpense(id)).data).toMatchObject({ paymentMethod: "CASH", bankAccountId: null, receipt: null });
    });

    it("refuses receipts of the wrong type", async () => {
        const { utilities } = await setup();
        const svg = new File(["<svg/>"], "x.svg", { type: "image/svg+xml" });
        const result = await saveExpense(null, base(utilities.id, { receipt: svg }));
        expect(result).toMatchObject({ success: false, error: expect.stringMatching(/PDF or a JPEG/) });
    });

    it("warns about a second expense with the same date and amount", async () => {
        const { utilities } = await setup();
        const first = await saveExpense(null, base(utilities.id, { vendor: "Demo Electric" }));
        expect(first.success).toBe(true);

        const again = await saveExpense(null, base(utilities.id, { vendor: "demo electric" }));
        expect(again.success).toBe(false);
        if (!again.success) expect(again.duplicate).toMatchObject({ description: "Electricity bill", amount: 18450 });

        // A different payee is not a duplicate; an explicit confirmation saves anyway
        expect((await saveExpense(null, base(utilities.id, { vendor: "Someone else" }))).success).toBe(true);
        expect((await saveExpense(null, base(utilities.id, { allowDuplicate: "1" }))).success).toBe(true);
        expect(await prisma.expense.count()).toBe(3);
    });

    it("totals the whole filtered period by category, beyond the first page", async () => {
        const { utilities, fuel } = await setup();
        for (let day = 1; day <= 30; day++) {
            const date = `2026-11-${String(day).padStart(2, "0")}`;
            await saveExpense(null, base(day % 3 === 0 ? fuel.id : utilities.id, { date, amount: "100", description: `Day ${day}` }));
            await saveExpense(null, base(utilities.id, { date, amount: "10.5", description: `Tea ${day}`, vendor: "Tea stall", allowDuplicate: "1" }));
        }
        await saveExpense(null, base(utilities.id, { date: "2026-12-01", amount: "999" }));

        const page = (await getExpenses(november())).data!;
        expect(page.count).toBe(60);
        expect(page.total).toBe(3315);
        expect(page.expenses).toHaveLength(50);
        expect(page.pageCount).toBe(2);
        expect(page.byCategory.map((c) => [c.name, c.total, c.count])).toEqual([
            ["Electricity & gas", 2315, 50],
            ["Fuel & generator", 1000, 10],
        ]);
        expect((await getExpenses(november({ page: "2" }))).data!.expenses).toHaveLength(10);

        expect((await getExpenses(november({ category: fuel.id }))).data!.total).toBe(1000);
        expect((await getExpenses(november({ q: "tea STALL" }))).data!.count).toBe(30);
        expect((await getExpenses(november({ method: "CHEQUE" }))).data!.count).toBe(0);
    });

    it("deletes an expense together with its receipt", async () => {
        const { utilities } = await setup();
        const file = new File([new Uint8Array([9])], "r.pdf", { type: "application/pdf" });
        const saved = await saveExpense(null, base(utilities.id, { receipt: file }));
        const id = saved.success ? saved.data.id : "";
        expect((await deleteExpense(id)).success).toBe(true);
        expect(await prisma.expenseReceipt.count()).toBe(0);
    });

    it("offers hidden categories only on expenses that already use them", async () => {
        const { utilities, fuel } = await setup();
        const saved = await saveExpense(null, base(fuel.id));
        const id = saved.success ? saved.data.id : "";
        expect((await setExpenseCategoryActive(fuel.id, false)).success).toBe(true);

        expect((await getExpenseFormOptions()).categories.map((c) => c.id)).toEqual([utilities.id]);
        expect((await getExpenseFormOptions({ categoryId: fuel.id })).categories).toHaveLength(2);

        // The old expense can still be saved; a new one cannot use the hidden category
        expect((await saveExpense(id, base(fuel.id, { amount: "500" }))).success).toBe(true);
        expect((await saveExpense(null, base(fuel.id, { amount: "600" }))).success).toBe(false);
    });

    it("protects categories that are in use and the last visible one", async () => {
        const { utilities, fuel } = await setup();
        await saveExpense(null, base(utilities.id));

        expect((await deleteExpenseCategory(utilities.id)).error).toMatch(/Hide it instead/);
        expect((await saveExpenseCategory(null, { name: "Electricity & gas" })).error).toMatch(/already exists/);
        expect((await saveExpenseCategory(utilities.id, { name: "Utilities", nameUrdu: "" })).success).toBe(true);

        expect((await setExpenseCategoryActive(fuel.id, false)).success).toBe(true);
        expect((await setExpenseCategoryActive(utilities.id, false)).error).toMatch(/at least one/);
        expect((await deleteExpenseCategory(fuel.id)).success).toBe(true);

        const list = (await getExpenseCategories()).data;
        expect(list).toEqual([{ id: utilities.id, name: "Utilities", nameUrdu: null, isActive: true, expenseCount: 1 }]);
    });
});
