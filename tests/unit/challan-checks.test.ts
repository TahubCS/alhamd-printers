import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewChallan, type OrderedLine, type RawChallan } from "@/lib/ai/challan-checks";

const readDocument = vi.fn();
vi.mock("@/lib/ai/gemini", () => ({
    readDocument: (...args: unknown[]) => readDocument(...args),
    firstPass: () => ({ model: "cheap-model", strong: false }),
    escalationPass: () => ({ model: "strong-model", strong: true }),
    nullable: (schema: object) => ({ anyOf: [schema, { type: "null" }] }),
}));
const { extractDataFromChallan } = await import("@/lib/ai/challan-extractor");

const order: OrderedLine[] = [
    { id: "roll", description: "PVC roll 0.9mm", remaining: 50, rate: 1547.25 },
    { id: "tape", description: "Packing tape", remaining: 20, rate: 75.5 },
];
const today = new Date("2026-12-29T12:00:00Z");

function raw(overrides: Partial<RawChallan> = {}): RawChallan {
    return {
        documentType: "delivery_challan",
        issuedByExpectedSupplier: true,
        challanNumber: " 118 ",
        date: "2026-12-28",
        items: [
            { description: "پی وی سی رول 0.9", orderLine: 1, quantity: 50, unit: "رول", rate: 1547.25, amount: 77362.5 },
            { description: "packing tape", orderLine: null, quantity: 20, unit: null, rate: null, amount: null },
        ],
        lastSerialNumber: 2,
        printedTotalQuantity: 70,
        printedTotalAmount: null,
        cutOff: false,
        unreadable: [],
        ...overrides,
    };
}
const review = (r: RawChallan, lines = order) => reviewChallan(r, lines, "m", false, today);
const codes = (r: RawChallan, lines = order) => review(r, lines).checks.map((c) => c.code);

describe("reviewChallan", () => {
    it("links Urdu and English lines to the order and passes a matching challan", () => {
        expect(review(raw())).toMatchObject({
            challanNumber: "118",
            checks: [],
            lines: [{ itemId: "roll", quantity: 50, printed: "50 رول" }, { itemId: "tape", quantity: 20, printed: "20" }],
        });
    });

    it("flags 500 delivered against 50 ordered", () => {
        const r = raw({ printedTotalQuantity: null });
        r.items[0] = { ...r.items[0], quantity: 500, rate: null, amount: null };
        expect(review(r).checks).toEqual([
            { code: "overDelivery", level: "error", values: { item: "PVC roll 0.9mm", delivered: 500, remaining: 50 } },
        ]);
    });

    it("treats a part delivery as a note, not an error", () => {
        const r = raw({ lastSerialNumber: 1, printedTotalQuantity: 30 });
        r.items = [{ ...r.items[0], quantity: 30, amount: null }];
        const result = review(r);
        expect(result.checks.map((c) => [c.code, c.level])).toEqual([["shortDelivery", "warning"], ["notDelivered", "warning"]]);
        expect(result.lines.map((l) => l.quantity)).toEqual([30, 0]);
    });

    it("adds up a repeated item and flags it", () => {
        const r = raw({ lastSerialNumber: 3, printedTotalQuantity: 120 });
        r.items.push({ ...r.items[0] });
        expect(review(r).lines[0]).toMatchObject({ quantity: 100, printed: "50 رول + 50 رول" });
        expect(codes(r)).toEqual(["repeatedItem", "overDelivery"]);
    });

    it("flags a different rate, bad arithmetic and wrong totals", () => {
        const r = raw({ printedTotalQuantity: 75 });
        r.items[0].rate = 1600;
        expect(codes(r)).toEqual(["lineMath", "rateMismatch", "quantityTotalMismatch"]);
    });

    it("flags items that were not ordered, including an impossible line number", () => {
        const r = raw({ printedTotalQuantity: null, lastSerialNumber: 3 });
        r.items.push({ description: "Hanger", orderLine: 9, quantity: 5, unit: null, rate: null, amount: null });
        expect(review(r).checks).toEqual([{ code: "notOnOrder", level: "error", line: 3, values: { item: "Hanger" } }]);
    });

    it("leaves unreadable and fractional quantities for a person", () => {
        const r = raw({ printedTotalQuantity: null });
        r.items[0] = { ...r.items[0], quantity: null };
        r.items[1] = { ...r.items[1], quantity: 12.5 };
        expect(review(r).lines.map((l) => l.quantity)).toEqual([null, null]);
        expect(codes(r)).toEqual(["zeroQuantity", "fractionalQuantity"]);
    });

    it("notices a repeat delivery of something already received, but not its absence", () => {
        const received = [{ ...order[0], remaining: 0 }, order[1]];
        expect(codes(raw(), received)).toEqual(["overDelivery"]);
        const r = raw({ lastSerialNumber: 1, printedTotalQuantity: 20 });
        r.items = [r.items[1]];
        expect(codes(r, received)).toEqual([]);
    });

    it("warns about the wrong paper or a cut-off photo", () => {
        expect(codes(raw({ issuedByExpectedSupplier: false, documentType: "other", cutOff: true, date: "2027-02-01" })))
            .toEqual(["futureDate", "otherSupplier", "notChallan", "cutOff"]);
    });
});

describe("extractDataFromChallan", () => {
    beforeEach(() => readDocument.mockReset());

    it("never shows the model ordered quantities or rates", async () => {
        readDocument.mockResolvedValueOnce(raw());
        await extractDataFromChallan("data", "image/jpeg", "Polymer Traders", order);
        expect(readDocument).toHaveBeenCalledTimes(1);
        const { instruction, systemInstruction } = readDocument.mock.calls[0][0];
        expect(instruction).toContain('1. "PVC roll 0.9mm"');
        expect(instruction + systemInstruction).not.toMatch(/1547|75\.5|\b50\b/);
    });

    it("reads again with the stronger model when the challan and order disagree", async () => {
        const misread = raw({ printedTotalQuantity: null });
        misread.items[0] = { ...misread.items[0], quantity: 500, amount: null };
        readDocument.mockResolvedValueOnce(misread).mockResolvedValueOnce(raw());
        const result = await extractDataFromChallan("data", "image/jpeg", "Polymer Traders", order);
        expect(result).toMatchObject({ model: "strong-model", escalated: true, checks: [] });
    });
});
