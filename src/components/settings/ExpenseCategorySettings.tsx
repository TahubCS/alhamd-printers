"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, Tag } from "lucide-react";
import {
    deleteExpenseCategory,
    saveExpenseCategory,
    setExpenseCategoryActive,
    type ExpenseCategoryInput,
} from "@/actions/expense-category";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

export interface ExpenseCategoryRow {
    id: string;
    name: string;
    nameUrdu: string | null;
    isActive: boolean;
    expenseCount: number;
}

const EMPTY: ExpenseCategoryInput = { name: "", nameUrdu: "" };

export default function ExpenseCategorySettings({ categories }: { categories: ExpenseCategoryRow[] }) {
    const t = useTranslations("settings.expenseCategories");
    const tActions = useTranslations("actions");
    const router = useRouter();
    // null: closed, "new": adding, otherwise the id being renamed
    const [editing, setEditing] = useState<string | null>(null);
    const [form, setForm] = useState<ExpenseCategoryInput>(EMPTY);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const run = async (action: () => Promise<{ success: boolean; error?: string }>) => {
        setBusy(true);
        setError(null);
        const result = await action();
        setBusy(false);
        if (!result.success) {
            setError(result.error ?? t("genericError"));
            return false;
        }
        router.refresh();
        return true;
    };

    const open = (row: ExpenseCategoryRow | null) => {
        setError(null);
        setEditing(row ? row.id : "new");
        setForm(row ? { name: row.name, nameUrdu: row.nameUrdu ?? "" } : EMPTY);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (await run(() => saveExpenseCategory(editing === "new" ? null : editing, form))) {
            setEditing(null);
            setForm(EMPTY);
        }
    };

    const editor = (
        <form onSubmit={handleSubmit} className="grid gap-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-tertiary)] p-5 sm:grid-cols-2">
            <Input
                id="category-name"
                label={t("name")}
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                maxLength={60}
                required
            />
            <Input
                id="category-name-urdu"
                label={t("nameUrdu")}
                value={form.nameUrdu ?? ""}
                onChange={(e) => setForm((prev) => ({ ...prev, nameUrdu: e.target.value }))}
                maxLength={60}
                dir="rtl"
                lang="ur"
            />
            <div className="flex justify-end gap-3 sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                    {tActions("cancel")}
                </Button>
                <Button type="submit" isLoading={busy}>
                    {tActions("save")}
                </Button>
            </div>
        </form>
    );

    return (
        <Card className="p-4 sm:p-6 sm:rtl:p-7">
            <CardHeader className="mb-6 flex-col items-start gap-4 space-y-0 p-0 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <CardTitle className="text-[var(--color-text-primary)]">{t("title")}</CardTitle>
                    <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{t("description")}</p>
                </div>
                {editing === null && (
                    <Button size="sm" onClick={() => open(null)}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        {t("add")}
                    </Button>
                )}
            </CardHeader>
            <CardContent className="space-y-4 p-0">
                {error && (
                    <p role="alert" className="rounded-lg border border-[#F3C3BE] bg-[var(--color-error-soft)] px-4 py-3 text-sm text-[var(--color-error)]">
                        {error}
                    </p>
                )}

                {editing === "new" && editor}

                {categories.length === 0 && editing === null ? (
                    <p className="py-8 text-center text-[var(--color-text-muted)]">{t("empty")}</p>
                ) : (
                    <ul className="divide-y divide-[var(--color-border)]">
                        {categories.map((category) =>
                            editing === category.id ? (
                                <li key={category.id} className="py-4">
                                    {editor}
                                </li>
                            ) : (
                                <li key={category.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex min-w-0 items-center gap-3">
                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-bg-hover)]">
                                            <Tag className="h-4 w-4 text-[var(--color-accent-primary)]" aria-hidden="true" />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="flex flex-wrap items-center gap-2 font-medium text-[var(--color-text-primary)]">
                                                {category.name}
                                                {category.nameUrdu && (
                                                    <span className="text-sm font-normal text-[var(--color-text-secondary)]" lang="ur">
                                                        {category.nameUrdu}
                                                    </span>
                                                )}
                                                {!category.isActive && <Badge variant="warning">{t("hidden")}</Badge>}
                                            </p>
                                            <p className="text-xs text-[var(--color-text-muted)]">{t("expenseCount", { count: category.expenseCount })}</p>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <Button size="sm" variant="ghost" disabled={busy || editing !== null} onClick={() => open(category)}>
                                            {tActions("edit")}
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant={category.isActive ? "outline" : "secondary"}
                                            disabled={busy}
                                            onClick={() => run(() => setExpenseCategoryActive(category.id, !category.isActive))}
                                        >
                                            {category.isActive ? t("hide") : t("show")}
                                        </Button>
                                        {category.expenseCount === 0 && (
                                            <Button
                                                size="sm"
                                                variant="danger"
                                                disabled={busy}
                                                onClick={() => {
                                                    if (window.confirm(t("confirmDelete", { name: category.name }))) {
                                                        void run(() => deleteExpenseCategory(category.id));
                                                    }
                                                }}
                                            >
                                                {tActions("delete")}
                                            </Button>
                                        )}
                                    </div>
                                </li>
                            )
                        )}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}
