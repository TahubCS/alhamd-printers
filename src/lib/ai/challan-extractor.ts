import { reviewChallan, type ExtractedChallanData, type OrderedLine, type RawChallan } from "./challan-checks";
import { countErrors } from "./extraction-checks";
import { escalationPass, firstPass, nullable, readDocument, type ReadPass } from "./gemini";

const text = { type: "string" };
const number = { type: "number" };

const CHALLAN_SCHEMA = {
    type: "object",
    properties: {
        documentType: { ...text, enum: ["delivery_challan", "invoice", "purchase_order", "receipt", "other"] },
        issuedByExpectedSupplier: nullable({ type: "boolean", description: "False only if the paper clearly names a different supplier; null if no supplier name is visible." }),
        challanNumber: nullable({ ...text, description: "Challan / bill number exactly as written." }),
        date: nullable({ ...text, description: "YYYY-MM-DD" }),
        items: {
            type: "array",
            description: "One entry per written item row, top to bottom.",
            items: {
                type: "object",
                properties: {
                    description: { ...text, description: "As written, in the original language." },
                    orderLine: nullable({ type: "integer", description: "Number of the ordered item this row refers to; null if none clearly fits." }),
                    quantity: nullable(number),
                    unit: nullable(text),
                    rate: nullable(number),
                    amount: nullable(number),
                },
                required: ["description", "orderLine", "quantity", "unit", "rate", "amount"],
            },
        },
        lastSerialNumber: nullable({ ...number, description: "Highest row number written in the table." }),
        printedTotalQuantity: nullable({ ...number, description: "Total quantity as written, not your own sum." }),
        printedTotalAmount: nullable({ ...number, description: "Total amount as written, not your own sum." }),
        cutOff: { type: "boolean", description: "True if part of the paper is outside the photo." },
        unreadable: { type: "array", items: text, description: "Fields you could not read with certainty, e.g. \"line 3 quantity\"." },
    },
    required: [
        "documentType", "issuedByExpectedSupplier", "challanNumber", "date", "items", "lastSerialNumber",
        "printedTotalQuantity", "printedTotalAmount", "cutOff", "unreadable",
    ],
};

const SYSTEM_INSTRUCTION = `You transcribe delivery challans that suppliers send to a PVC packaging workshop in Pakistan. They are often phone photos, handwritten, in Urdu, English or both.

Transcribe; do not interpret. Accuracy matters more than completeness.
- Return one item per written row, in order. Do not merge, split or skip rows, and never invent rows. Total rows are not items.
- Copy numbers as written: remove thousands separators and currency symbols, convert Urdu/Arabic digits (۰-۹) to 0-9.
- If a cell is empty or cannot be read, return null. Never calculate a missing value from other cells.
- Totals are what the paper says, not your own sums. null if not written.
- You are given the names of the items we ordered. Use them only to set orderLine: a row may name the same item in another language, spelling or abbreviation. Sizes and thicknesses must agree. If none clearly fits, orderLine is null.
- Dates put the day first: 05/02/2026 is 5 February 2026. Return YYYY-MM-DD.
- When something is unclear (handwriting, blur, stamps over text), give your best reading and list it in unreadable.`;

async function read(pass: ReadPass, file: { base64: string; mimeType: string }, supplierName: string, order: OrderedLine[]) {
    const ordered = order.map((line, i) => `${i + 1}. ${JSON.stringify(line.description)}`).join("\n");
    const raw = await readDocument<RawChallan>({
        task: "supplier-challan",
        pass,
        systemInstruction: SYSTEM_INSTRUCTION,
        instruction: `Transcribe this delivery challan.\nExpected supplier: ${JSON.stringify(supplierName)}\nItems we ordered:\n${ordered}`,
        file,
        schema: CHALLAN_SCHEMA,
    });
    return reviewChallan(raw, order, pass.model, pass.strong);
}

/** Cheap model first; the stronger model when a check fails, keeping the reading with fewer errors. */
export async function extractDataFromChallan(
    fileBase64: string, mimeType: string, supplierName: string, order: OrderedLine[],
): Promise<ExtractedChallanData | null> {
    const file = { base64: fileBase64, mimeType };
    let first: ExtractedChallanData | null = null;
    try {
        first = await read(firstPass(), file, supplierName, order);
        if (countErrors(first.checks) === 0) return first;
    } catch (error) {
        console.error("Challan extraction (first pass) failed:", error);
    }

    const strong = escalationPass();
    if (!strong) return first;
    try {
        const second = await read(strong, file, supplierName, order);
        return !first || countErrors(second.checks) <= countErrors(first.checks) ? second : first;
    } catch (error) {
        console.error("Challan extraction (escalation) failed:", error);
        return first;
    }
}
