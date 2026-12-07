import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getExpense, getExpenseFormOptions } from "@/actions/expense";
import ExpenseForm from "@/components/expenses/ExpenseForm";
import PageHeader from "@/components/layout/PageHeader";
import { isAiConfigured } from "@/lib/ai/gemini";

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
                }}
                savedReceipt={expense.receipt}
                aiEnabled={isAiConfigured()}
                options={options}
                locale={locale}
            />
        </div>
    );
}
