import { getTranslations } from "next-intl/server";
import { getExpense, getExpenseFormOptions } from "@/actions/expense";
import ExpenseForm, { type ExpenseFormValues } from "@/components/expenses/ExpenseForm";
import PageHeader from "@/components/layout/PageHeader";
import { isAiConfigured } from "@/lib/ai/gemini";
import { taxIncluded } from "@/lib/expenses";
import { todayIso } from "@/lib/periods";

export const dynamic = "force-dynamic";

interface PageProps {
    params: Promise<{ locale: string }>;
    searchParams: Promise<{ copy?: string }>;
}

export default async function NewExpensePage({ params, searchParams }: PageProps) {
    const { locale } = await params;
    const { copy } = await searchParams;
    const t = await getTranslations("expenses.form");

    // "Record again": the same payee, category, amount and tax, dated today, without the receipt
    const source = copy ? await getExpense(copy) : null;
    const original = source?.success ? source.data : null;
    const options = await getExpenseFormOptions();

    const initial: ExpenseFormValues = {
        date: todayIso(),
        description: original?.description ?? "",
        amount: original ? String(original.amount) : "",
        categoryId: original && options.categories.some((c) => c.id === original.categoryId) ? original.categoryId : "",
        vendor: original?.vendor ?? "",
        paymentMethod: original?.paymentMethod ?? "CASH",
        bankAccountId: original?.bankAccountId && options.bankAccounts.some((a) => a.id === original.bankAccountId) ? original.bankAccountId : "",
        reference: "",
        notes: "",
        hasSalesTax: original?.taxRate != null,
        taxRate: original?.taxRate != null ? String(original.taxRate) : "",
        taxAmount:
            original?.taxRate != null && taxIncluded(original.amount, original.taxRate) !== original.taxAmount ? String(original.taxAmount) : "",
        vendorTaxNumber: original?.vendorTaxNumber ?? "",
        isPettyCash: original?.isPettyCash ?? false,
    };

    return (
        <div className="mx-auto max-w-3xl animate-fade-in">
            <PageHeader title={t("createTitle")} subtitle={t("createSubtitle")} />
            <ExpenseForm initial={initial} copied={Boolean(original)} aiEnabled={isAiConfigured()} options={options} locale={locale} />
        </div>
    );
}
