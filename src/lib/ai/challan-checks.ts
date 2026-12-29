import { roundMoney } from "@/lib/finance";
import { near, parseIsoDate, type ExtractionCheck } from "./extraction-checks";
import { normalizeText } from "./product-match";

/*
 * Compares a supplier's delivery challan with our purchase order. The model
 * only reads the paper and says which ordered item each line refers to (needed
 * because challans are often in Urdu and orders in English). It is never shown
 * the ordered quantities or rates, so it cannot copy them instead of reading.
 */

/** Shape the model returns for a supplier challan (see CHALLAN_SCHEMA). */
export interface RawChallan {
    documentType: string;
    issuedByExpectedSupplier: boolean | null;
    challanNumber: string | null;
    date: string | null;
    items: {
        description: string;
        /** 1-based position in the list of ordered items, null if none fits */
        orderLine: number | null;
        quantity: number | null;
        unit: string | null;
        rate: number | null;
        amount: number | null;
    }[];
    lastSerialNumber: number | null;
    printedTotalQuantity: number | null;
    printedTotalAmount: number | null;
    cutOff: boolean;
    unreadable: string[];
}

export interface OrderedLine {
    id: string;
    description: string;
    remaining: number;
    rate: number;
}

export interface ChallanOrderLine {
    itemId: string;
    /** Whole quantity to put in the form; null when a person has to enter it */
    quantity: number | null;
    /** What the challan says for this item, e.g. "10 رول"; null if not on it */
    printed: string | null;
}

export interface ExtractedChallanData {
    challanNumber: string | null;
    date: string | null;
    lines: ChallanOrderLine[];
    checks: ExtractionCheck[];
    model: string;
    escalated: boolean;
}

function matchOrderLine(item: RawChallan["items"][number], order: OrderedLine[]): number | null {
    const text = normalizeText(item.description);
    const exact = order.flatMap((line, index) => (text && normalizeText(line.description) === text ? [index] : []));
    if (exact.length === 1) return exact[0];
    const index = (item.orderLine ?? 0) - 1;
    return Number.isInteger(index) && index >= 0 && index < order.length ? index : null;
}

export function reviewChallan(raw: RawChallan, order: OrderedLine[], model: string, escalated = false, today = new Date()): ExtractedChallanData {
    const checks: ExtractionCheck[] = [];
    const items = raw.items.filter((item) => item.description.trim());
    const matched = order.map(() => [] as typeof items);

    if (items.length === 0) checks.push({ code: "noItems", level: "error" });
    if (raw.lastSerialNumber && raw.lastSerialNumber !== items.length) {
        checks.push({ code: "rowCount", level: "error", values: { printed: raw.lastSerialNumber, found: items.length } });
    }

    items.forEach((item, i) => {
        const line = i + 1;
        const { quantity, rate, amount } = item;
        if (!quantity || quantity <= 0) checks.push({ code: "zeroQuantity", level: "error", line });
        if (quantity && rate !== null && amount !== null && !near(amount, quantity * rate)) {
            checks.push({ code: "lineMath", level: "error", line, values: { printed: amount, expected: roundMoney(quantity * rate) } });
        }
        const index = matchOrderLine(item, order);
        if (index === null) {
            checks.push({ code: "notOnOrder", level: "error", line, values: { item: item.description.trim() } });
            return;
        }
        matched[index].push(item);
        if (rate !== null && Math.abs(rate - order[index].rate) >= 0.01) {
            checks.push({ code: "rateMismatch", level: "error", line, values: { printed: rate, ordered: order[index].rate } });
        }
    });

    const quantities = items.map((item) => item.quantity);
    const allQuantities = quantities.every((q): q is number => q !== null);
    if (raw.printedTotalQuantity !== null && items.length > 0 && allQuantities) {
        const sum = roundMoney(quantities.reduce<number>((total, q) => total + (q ?? 0), 0));
        if (Math.abs(sum - raw.printedTotalQuantity) > 0.01) {
            checks.push({ code: "quantityTotalMismatch", level: "error", values: { printed: raw.printedTotalQuantity, calculated: sum } });
        }
    }
    if (raw.printedTotalAmount !== null && items.length > 0 && items.every((item) => item.amount !== null)) {
        const sum = roundMoney(items.reduce((total, item) => total + (item.amount ?? 0), 0));
        if (!near(sum, raw.printedTotalAmount)) {
            checks.push({ code: "totalMismatch", level: "error", values: { printed: raw.printedTotalAmount, calculated: sum } });
        }
    }

    const lines = order.map((ordered, index): ChallanOrderLine => {
        const found = matched[index];
        const item = ordered.description;
        if (found.length === 0) {
            if (items.length > 0 && ordered.remaining > 0) checks.push({ code: "notDelivered", level: "warning", values: { item } });
            return { itemId: ordered.id, quantity: 0, printed: null };
        }
        if (found.length > 1) checks.push({ code: "repeatedItem", level: "warning", values: { item, count: found.length } });

        const printed = found.map((f) => [f.quantity ?? "?", f.unit?.trim()].filter(Boolean).join(" ")).join(" + ");
        if (found.some((f) => !f.quantity || f.quantity <= 0)) return { itemId: ordered.id, quantity: null, printed };

        const total = roundMoney(found.reduce((sum, f) => sum + (f.quantity ?? 0), 0));
        if (!Number.isInteger(total)) {
            checks.push({ code: "fractionalQuantity", level: "warning", values: { item, delivered: total } });
            return { itemId: ordered.id, quantity: null, printed };
        }
        if (total > ordered.remaining) {
            checks.push({ code: "overDelivery", level: "error", values: { item, delivered: total, remaining: ordered.remaining } });
        } else if (total < ordered.remaining) {
            checks.push({ code: "shortDelivery", level: "warning", values: { item, delivered: total, remaining: ordered.remaining } });
        }
        return { itemId: ordered.id, quantity: total, printed };
    });

    const date = parseIsoDate(raw.date);
    if (raw.date && !date) checks.push({ code: "invalidDate", level: "warning", values: { value: raw.date } });
    if (date && new Date(`${date}T00:00:00Z`).getTime() - today.getTime() > 86_400_000) {
        checks.push({ code: "futureDate", level: "warning", values: { value: date } });
    }
    if (raw.issuedByExpectedSupplier === false) checks.push({ code: "otherSupplier", level: "warning" });
    if (!["delivery_challan", "invoice"].includes(raw.documentType)) checks.push({ code: "notChallan", level: "warning" });
    if (raw.cutOff) checks.push({ code: "cutOff", level: "warning" });
    const unreadable = raw.unreadable.map((u) => u.trim()).filter(Boolean);
    if (unreadable.length > 0) checks.push({ code: "unreadable", level: "warning", values: { fields: unreadable.join(", ") } });

    return { challanNumber: raw.challanNumber?.trim() || null, date, lines, checks, model, escalated };
}
