import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getExpense, getExpenseFormOptions } from "@/actions/expense";
import ExpenseForm from "@/components/expenses/ExpenseForm";
import PageHeader from "@/components/layout/PageHeader";
import ExpenseHistory from "@/components/expenses/ExpenseHistory";
import { isAiConfigured } from "@/lib/ai/gemini";
import { taxIncluded } from "@/lib/expenses";

export const dynamic = "force-dynamic";

interface PageProps {
    params: Promise<{ locale: string; id: string }>;
}

export default async function EditExpensePage({ params }: PageProps) {
    const { locale, id } = await params;
    const t = await getTranslations("expenses.form");
    const result = await getExpense(id);
    if (!result.success) notFound();
    const expense = result.data;
    const options = await getExpenseFormOptions({ categoryId: expense.categoryId, bankAccountId: expense.bankAccountId });

    return (
        <div className="mx-auto max-w-3xl animate-fade-in">
            <PageHeader title={t("editTitle")} subtitle={t("editSubtitle")} />
            <ExpenseForm
                expenseId={expense.id}
                initial={{
                    date: expense.date,
                    description: expense.description,
                    amount: String(expense.amount),
                    categoryId: expense.categoryId,
                    vendor: expense.vendor ?? "",
                    paymentMethod: expense.paymentMethod,
                    bankAccountId: expense.bankAccountId ?? "",
                    reference: expense.reference ?? "",
                    notes: expense.notes ?? "",
                    hasSalesTax: expense.taxRate !== null,
                    taxRate: expense.taxRate !== null ? String(expense.taxRate) : "",
                    // A figure that matches the rate stays automatic, so changing the total updates it
                    taxAmount:
                        expense.taxRate !== null && taxIncluded(expense.amount, expense.taxRate) !== expense.taxAmount
                            ? String(expense.taxAmount)
                            : "",
                    vendorTaxNumber: expense.vendorTaxNumber ?? "",
                    isPettyCash: expense.isPettyCash,
                }}
                savedReceipt={expense.receipt}
                aiEnabled={isAiConfigured()}
                options={options}
                locale={locale}
            />
            <ExpenseHistory entries={expense.history} locale={locale} />
        </div>
    );
}
