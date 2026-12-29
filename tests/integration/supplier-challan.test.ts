import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RawChallan } from "@/lib/ai/challan-checks";

const readDocument = vi.fn();
vi.mock("@/lib/ai/gemini", async (original) => ({
    ...(await original<typeof import("@/lib/ai/gemini")>()),
    readDocument: (...args: unknown[]) => readDocument(...args),
}));

import { createPurchaseOrder, getPurchaseOrderById, getSupplierById, receivePurchaseOrder, saveSupplier, scanSupplierChallan } from "@/actions/supplier";
import { hasTestDatabase, resetDatabase } from "./db";

describe.skipIf(!hasTestDatabase)("supplier challan scan", () => {
    beforeEach(async () => {
        readDocument.mockReset();
        await resetDatabase();
    });

    it("compares with what is outstanding and saves nothing", async () => {
        const supplier = (await saveSupplier(null, { name: "Polymer Traders" })).data!;
        const po = (await createPurchaseOrder({
            supplierId: supplier.id, date: "2026-10-01", items: [{ description: "PVC roll 0.9mm", quantity: 10, rate: 1500 }],
        })).data!;
        const item = (await getPurchaseOrderById(po.id)).data!.items[0];
        await receivePurchaseOrder(po.id, [{ itemId: item.id, quantity: 4 }]);

        const raw: RawChallan = {
            documentType: "delivery_challan", issuedByExpectedSupplier: true, challanNumber: "7", date: "2026-10-02",
            items: [{ description: "PVC roll 0.9mm", orderLine: 1, quantity: 8, unit: null, rate: 1500, amount: 12000 }],
            lastSerialNumber: 1, printedTotalQuantity: 8, printedTotalAmount: 12000, cutOff: false, unreadable: [],
        };
        readDocument.mockResolvedValue(raw);
        const form = new FormData();
        form.append("file", new File(["photo"], "challan.jpg", { type: "image/jpeg" }));
        const result = await scanSupplierChallan(po.id, form);

        expect(result.data!.checks).toEqual([
            { code: "overDelivery", level: "error", values: { item: "PVC roll 0.9mm", delivered: 8, remaining: 6 } },
        ]);
        expect((await getPurchaseOrderById(po.id)).data!.items[0].receivedQuantity).toBe(4);
        expect((await getSupplierById(supplier.id)).data!.balance).toBe(6000);
    });

    it("rejects files that cannot be read", async () => {
        const form = new FormData();
        form.append("file", new File(["x"], "notes.txt", { type: "text/plain" }));
        expect((await scanSupplierChallan("any", form)).success).toBe(false);
        expect(readDocument).not.toHaveBeenCalled();
    });
});
