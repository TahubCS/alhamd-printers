"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { deleteExpense } from "@/actions/expense";

export default function DeleteExpenseButton({ expenseId }: { expenseId: string }) {
    const t = useTranslations("expenses");
    const [isDeleting, setIsDeleting] = useState(false);
    const router = useRouter();

    const handleDelete = async () => {
        if (!window.confirm(t("confirmDelete"))) return;

        setIsDeleting(true);
        const result = await deleteExpense(expenseId);
        setIsDeleting(false);

        if (result.success) {
            router.refresh();
        } else {
            window.alert(result.error || t("deleteFailed"));
        }
    };

    return (
        <Button
            size="sm"
            variant="ghost"
            onClick={handleDelete}
            disabled={isDeleting}
            aria-label={t("table.delete")}
            title={t("table.delete")}
            className="text-[var(--color-error)]"
        >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
    );
}
