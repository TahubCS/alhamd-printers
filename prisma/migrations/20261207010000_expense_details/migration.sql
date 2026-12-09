-- Expenses gain a category, who was paid, how they were paid and a stored receipt.
-- Existing expenses are kept: each is given a category from keywords in its
-- description (English or Urdu), or "Other" when nothing matches. They can be
-- recategorised from the edit screen.

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameUrdu" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_name_key" ON "ExpenseCategory"("name");

-- Default categories for a print and packaging workshop
INSERT INTO "ExpenseCategory" ("id", "name", "nameUrdu", "updatedAt") VALUES
    ('expcat_utilities',   'Electricity & gas',          'بجلی و گیس',               CURRENT_TIMESTAMP),
    ('expcat_fuel',        'Fuel & generator',           'ایندھن و جنریٹر',          CURRENT_TIMESTAMP),
    ('expcat_rent',        'Rent',                       'کرایہ',                    CURRENT_TIMESTAMP),
    ('expcat_repairs',     'Repairs & maintenance',      'مرمت و دیکھ بھال',         CURRENT_TIMESTAMP),
    ('expcat_consumables', 'Printing consumables',       'پرنٹنگ کا سامان',          CURRENT_TIMESTAMP),
    ('expcat_transport',   'Transport & courier',        'ٹرانسپورٹ و کوریئر',       CURRENT_TIMESTAMP),
    ('expcat_telecom',     'Phone & internet',           'فون و انٹرنیٹ',            CURRENT_TIMESTAMP),
    ('expcat_welfare',     'Staff welfare & refreshments', 'عملے کی سہولت و چائے',   CURRENT_TIMESTAMP),
    ('expcat_office',      'Office supplies',            'دفتری سامان',              CURRENT_TIMESTAMP),
    ('expcat_bank',        'Bank charges',               'بینک چارجز',               CURRENT_TIMESTAMP),
    ('expcat_taxes',       'Taxes & government fees',    'ٹیکس و سرکاری فیس',        CURRENT_TIMESTAMP),
    ('expcat_other',       'Other',                      'دیگر',                     CURRENT_TIMESTAMP);

-- AlterTable: new columns, categoryId filled before it becomes required.
-- receiptUrl is dropped: no screen ever wrote it, so it holds no data.
ALTER TABLE "Expense" DROP COLUMN "receiptUrl",
ADD COLUMN     "bankAccountId" TEXT,
ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'CASH',
ADD COLUMN     "reference" TEXT,
ADD COLUMN     "vendor" TEXT;

UPDATE "Expense" SET "categoryId" = CASE
    WHEN "description" ~* '(electric|bijli|k-?electric|\mgas\M|sui|wapda|بجلی|گیس)' THEN 'expcat_utilities'
    WHEN "description" ~* '(diesel|petrol|fuel|generator|ڈیزل|پیٹرول|جنریٹر)' THEN 'expcat_fuel'
    WHEN "description" ~* '(\mrent\M|kiraya|کرایہ)' THEN 'expcat_rent'
    WHEN "description" ~* '(repair|maintenance|service|mechanic|مرمت)' THEN 'expcat_repairs'
    WHEN "description" ~* '(\mink\M|solvent|thinner|plate|سیاہی|سالوینٹ)' THEN 'expcat_consumables'
    WHEN "description" ~* '(courier|transport|delivery|freight|rickshaw|loader|کوریئر|ٹرانسپورٹ)' THEN 'expcat_transport'
    WHEN "description" ~* '(internet|phone|mobile|ptcl|انٹرنیٹ|فون)' THEN 'expcat_telecom'
    WHEN "description" ~* '(\mtea\M|refreshment|food|lunch|chai|چائے|کھانا)' THEN 'expcat_welfare'
    WHEN "description" ~* '(stationery|office|paper|دفتر)' THEN 'expcat_office'
    WHEN "description" ~* '(bank charge|bank fee)' THEN 'expcat_bank'
    WHEN "description" ~* '(\mtax\M|\mfee\M|challan|ٹیکس)' THEN 'expcat_taxes'
    ELSE 'expcat_other'
END;

ALTER TABLE "Expense" ALTER COLUMN "categoryId" SET NOT NULL;

-- CreateTable
CREATE TABLE "ExpenseReceipt" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseReceipt_expenseId_key" ON "ExpenseReceipt"("expenseId");

-- CreateIndex
CREATE INDEX "Expense_date_idx" ON "Expense"("date");

-- CreateIndex
CREATE INDEX "Expense_categoryId_idx" ON "Expense"("categoryId");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseReceipt" ADD CONSTRAINT "ExpenseReceipt_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;
