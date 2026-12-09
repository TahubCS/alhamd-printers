import { countErrors, reviewReceipt, type ExtractedReceiptData, type RawReceipt } from "./extraction-checks";
import { escalationPass, firstPass, nullable, readDocument, type ReadPass } from "./gemini";

export type { ExtractedReceiptData } from "./extraction-checks";

function receiptSchema(categories: string[]) {
    return {
        type: "object",
        properties: {
            isReceipt: { type: "boolean", description: "False if this is not a receipt, bill or cash memo." },
            description: {
                type: "string",
                description: "What was paid for, in plain English, under 100 characters, e.g. \"Diesel - 50 litres\" or \"Electricity bill - September\".",
            },
            vendor: nullable({ type: "string", description: "Shop, company or person who was paid." }),
            amount: nullable({ type: "number", description: "Final amount paid (grand total / net payable) as printed." }),
            lineItemsTotal: nullable({ type: "number", description: "Sum of the printed item amounts, only if items with amounts are listed." }),
            currency: nullable({ type: "string", description: "Currency as printed; PKR for Rs or روپے." }),
            date: nullable({ type: "string", description: "Receipt date as YYYY-MM-DD." }),
            category: nullable({
                type: "string",
                enum: categories.length > 0 ? categories : ["Other"],
                description: "The expense category this most likely belongs to, or null if none fits.",
            }),
            salesTax: nullable({
                type: "number",
                description: "Sales tax (GST) amount printed on the bill, or null if the bill shows no sales tax.",
            }),
            sellerTaxNumber: nullable({ type: "string", description: "Seller's NTN or STRN (sales tax registration number) as printed." }),
            unreadable: { type: "array", items: { type: "string" }, description: "Fields you could not read with certainty." },
        },
        required: [
            "isReceipt",
            "description",
            "vendor",
            "amount",
            "lineItemsTotal",
            "currency",
            "date",
            "category",
            "salesTax",
            "sellerTaxNumber",
            "unreadable",
        ],
    };
}

const SYSTEM_INSTRUCTION = `You read expense receipts for a business in Pakistan. Receipts may be printed, handwritten, or in English, Urdu or both.

- amount is the final total paid as printed (Grand Total, Net, Total Payable). Do not use a subtotal, a tax line or the cash tendered/change.
- Copy numbers as printed: remove thousands separators and currency symbols, convert Urdu/Arabic digits to 0-9. Do not round.
- If no total is printed, return null for amount; do not add the items up yourself.
- Pakistani dates put the day first: 05/02/2026 is 5 February 2026. Return YYYY-MM-DD, or null if no date is visible.
- Write the description in English, translating Urdu, and include quantity or billing period when printed.
- vendor is who was paid: the shop, company or person named at the top or on the stamp.
- category: pick the closest category from the list; use null rather than guess when none fits.
- salesTax is the sales tax / GST / ST amount printed on a sales tax invoice. Use null when the bill shows none; never work it out yourself.
- sellerTaxNumber is the seller's NTN or STRN printed on the bill, or null. Not the buyer's.
- When something is unclear, give your best reading and list it in unreadable.`;

async function read(pass: ReadPass, file: { base64: string; mimeType: string }, categories: string[]) {
    const raw = await readDocument<RawReceipt>({
        task: "receipt",
        pass,
        systemInstruction: SYSTEM_INSTRUCTION,
        instruction: "Read this receipt.",
        file,
        schema: receiptSchema(categories),
    });
    return reviewReceipt(raw, pass.model, pass.strong, new Date(), categories);
}

/** Cheap model first; the stronger model only when no total could be read. */
export async function extractDataFromReceipt(
    fileBase64: string,
    mimeType: string,
    categories: string[] = []
): Promise<ExtractedReceiptData | null> {
    const file = { base64: fileBase64, mimeType };
    let first: ExtractedReceiptData | null = null;
    try {
        first = await read(firstPass(), file, categories);
        if (countErrors(first.checks) === 0) return first;
    } catch (error) {
        console.error("Receipt extraction (first pass) failed:", error);
    }

    const strong = escalationPass();
    if (!strong) return first;
    try {
        const second = await read(strong, file, categories);
        return !first || countErrors(second.checks) <= countErrors(first.checks) ? second : first;
    } catch (error) {
        console.error("Receipt extraction (escalation) failed:", error);
        return first;
    }
}
