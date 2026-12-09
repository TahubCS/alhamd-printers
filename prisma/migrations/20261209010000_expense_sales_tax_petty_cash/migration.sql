-- Sales tax included in a bill, the payee's tax number, and whether petty cash paid it
ALTER TABLE "Expense" ADD COLUMN     "isPettyCash" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxRate" DECIMAL(5,2),
ADD COLUMN     "vendorTaxNumber" TEXT;
