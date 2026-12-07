"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, ExternalLink, FileText, Info, Loader2, Sparkles, Upload } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { saveExpense, scanReceipt, type PossibleDuplicate } from "@/actions/expense";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import ExtractionChecks from "@/components/ai/ExtractionChecks";
import type { ExtractedReceiptData } from "@/lib/ai/extraction-checks";
import { PAYMENT_METHODS, type PaymentMethodValue } from "@/lib/expenses";
import { monthPeriod } from "@/lib/periods";
import { MAX_UPLOAD_BYTES, SUPPORTED_MIME_TYPES } from "@/lib/uploads";
import { formatPKR } from "@/lib/utils";

export interface ExpenseFormValues {
    date: string;
    description: string;
    amount: string;
    categoryId: string;
    vendor: string;
    paymentMethod: PaymentMethodValue;
    bankAccountId: string;
    reference: string;
    notes: string;
}

export interface ExpenseFormOptions {
    categories: { id: string; name: string; nameUrdu: string | null }[];
    bankAccounts: { id: string; label: string }[];
    vendors: string[];
}

interface ExpenseFormProps {
    expenseId?: string;
    initial: ExpenseFormValues;
    savedReceipt?: { fileName: string; size: number } | null;
    copied?: boolean;
    aiEnabled: boolean;
    options: ExpenseFormOptions;
    locale: string;
}

const LABEL = "mb-1.5 block text-[13px] font-medium text-[var(--color-text-primary)]";

function fileSize(bytes: number) {
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ExpenseForm({ expenseId, initial, savedReceipt = null, copied = false, aiEnabled, options, locale }: ExpenseFormProps) {
    const t = useTranslations("expenses.form");
    const tExpenses = useTranslations("expenses");
    const tActions = useTranslations("actions");
    const router = useRouter();
    const isUrdu = locale === "ur";
    const isEdit = Boolean(expenseId);

    const [values, setValues] = useState<ExpenseFormValues>(initial);
    const [receipt, setReceipt] = useState<File | null>(null);
    const [removeSaved, setRemoveSaved] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [isScanning, setIsScanning] = useState(false);
    const [scan, setScan] = useState<Pick<ExtractedReceiptData, "checks" | "model" | "escalated"> | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [duplicate, setDuplicate] = useState<PossibleDuplicate | null>(null);

    const set = (field: keyof ExpenseFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        setValues((prev) => ({ ...prev, [field]: e.target.value }));

    const readReceipt = useCallback(
        async (file: File) => {
            setIsScanning(true);
            setScan(null);
            setError(null);
            try {
                const formData = new FormData();
                formData.append("file", file);
                const result = await scanReceipt(formData);
                if (!result.success || !result.data) {
                    setError(t("scanFailed"));
                    return;
                }
                const data = result.data;
                setValues((prev) => ({
                    ...prev,
                    description: data.description || prev.description,
                    amount: data.amount > 0 ? String(data.amount) : prev.amount,
                    date: data.date || prev.date,
                    vendor: data.vendor || prev.vendor,
                    categoryId: data.categoryId || prev.categoryId,
                }));
                setScan({ checks: data.checks, model: data.model, escalated: data.escalated });
            } catch (err) {
                console.error(err);
                setError(t("scanFailed"));
            } finally {
                setIsScanning(false);
            }
        },
        [t]
    );

    const chooseFile = useCallback(
        (file: File) => {
            setError(null);
            if (!SUPPORTED_MIME_TYPES.has(file.type)) {
                setError(t("receipt.wrongType"));
                return;
            }
            if (file.size > MAX_UPLOAD_BYTES) {
                setError(t("receipt.tooLarge"));
                return;
            }
            setReceipt(file);
            setRemoveSaved(false);
            // A new expense is filled in from its receipt straight away; an edited one only on request
            if (aiEnabled && !isEdit) void readReceipt(file);
        },
        [aiEnabled, isEdit, readReceipt, t]
    );

    const onDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) chooseFile(file);
    };

    const submit = async (allowDuplicate: boolean) => {
        setError(null);
        if (!values.categoryId) return setError(t("categoryRequired"));
        if (!values.description.trim()) return setError(t("descriptionRequired"));
        if (!(Number(values.amount) > 0)) return setError(t("amountRequired"));

        const formData = new FormData();
        for (const [key, value] of Object.entries(values)) formData.append(key, value);
        if (receipt) formData.append("receipt", receipt);
        if (removeSaved) formData.append("removeReceipt", "1");
        if (allowDuplicate) formData.append("allowDuplicate", "1");

        setIsSubmitting(true);
        try {
            const result = await saveExpense(expenseId ?? null, formData);
            if (result.success) {
                const month = monthPeriod(values.date);
                router.push(`/expenses?from=${month.from}&to=${month.to}`);
                router.refresh();
                return;
            }
            if (result.duplicate) {
                setDuplicate(result.duplicate);
            } else {
                setError(result.error || t("saveFailed"));
            }
        } catch (err) {
            console.error(err);
            setError(t("saveFailed"));
        } finally {
            setIsSubmitting(false);
        }
    };

    const hasSaved = Boolean(savedReceipt) && !removeSaved && !receipt;

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                setDuplicate(null);
                void submit(false);
            }}
            className="space-y-6"
            noValidate
        >
            <p className="flex gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-subtle)] px-4 py-3 text-sm text-[var(--color-text-secondary)]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
                {t("notHere")}
            </p>

            {copied && (
                <p className="rounded-lg border border-[#F2D6A6] bg-[var(--color-warning-soft)] px-4 py-3 text-sm text-[var(--color-text-primary)]">{t("copyNotice")}</p>
            )}

            {/* Receipt: attach, and on a new expense read it to fill the form */}
            <Card
                className={`border-2 border-dashed transition-colors ${isDragging ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10" : "border-[var(--color-border)]"}`}
                onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={onDrop}
            >
                <CardContent className="space-y-4 p-5">
                    <div className="flex items-start gap-3">
                        {aiEnabled ? (
                            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                        ) : (
                            <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
                        )}
                        <div>
                            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{t("receipt.title")}</h2>
                            <p className="mt-0.5 text-sm text-[var(--color-text-secondary)]">
                                {isDragging ? t("receipt.dropHere") : aiEnabled && !isEdit ? t("receipt.scanHint") : t("receipt.attachHint")}
                            </p>
                        </div>
                    </div>

                    {hasSaved && savedReceipt && (
                        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[var(--color-bg-subtle)] px-3 py-2 text-sm">
                            <FileText className="h-4 w-4 text-[var(--color-text-muted)]" aria-hidden="true" />
                            <span className="text-[var(--color-text-primary)]">
                                {t("receipt.current")}: {savedReceipt.fileName}
                                <span className="ms-2 text-[var(--color-text-muted)]">{fileSize(savedReceipt.size)}</span>
                            </span>
                            <a
                                href={`/api/expenses/${expenseId}/receipt`}
                                target="_blank"
                                rel="noopener"
                                className="inline-flex items-center gap-1 text-[var(--color-primary)] hover:underline"
                            >
                                {t("receipt.view")}
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                            <button type="button" className="text-[var(--color-error)] hover:underline" onClick={() => setRemoveSaved(true)}>
                                {t("receipt.remove")}
                            </button>
                        </div>
                    )}

                    {removeSaved && !receipt && (
                        <p className="text-sm text-[var(--color-warning)]">
                            {t("receipt.willRemove")}{" "}
                            <button type="button" className="font-medium underline" onClick={() => setRemoveSaved(false)}>
                                {t("receipt.undo")}
                            </button>
                        </p>
                    )}

                    {receipt && (
                        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[var(--color-bg-subtle)] px-3 py-2 text-sm">
                            <FileText className="h-4 w-4 text-[var(--color-text-muted)]" aria-hidden="true" />
                            <span className="text-[var(--color-text-primary)]">
                                {receipt.name}
                                <span className="ms-2 text-[var(--color-text-muted)]">{fileSize(receipt.size)}</span>
                            </span>
                            {aiEnabled && isEdit && !isScanning && (
                                <button type="button" className="inline-flex items-center gap-1 text-[var(--color-primary)] hover:underline" onClick={() => readReceipt(receipt)}>
                                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                    {t("receipt.readAgain")}
                                </button>
                            )}
                            <button
                                type="button"
                                className="text-[var(--color-error)] hover:underline"
                                onClick={() => {
                                    setReceipt(null);
                                    setScan(null);
                                }}
                            >
                                {t("receipt.remove")}
                            </button>
                        </div>
                    )}

                    {isScanning ? (
                        <p className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]" role="status">
                            <Loader2 className="h-4 w-4 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
                            {t("receipt.scanning")}
                        </p>
                    ) : (
                        <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-card)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)] focus-within:ring-2 focus-within:ring-[var(--color-primary)]">
                                <Upload className="h-4 w-4" aria-hidden="true" />
                                {receipt || hasSaved ? t("receipt.replace") : t("receipt.choose")}
                                <input
                                    type="file"
                                    accept="image/*,application/pdf"
                                    className="sr-only"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) chooseFile(file);
                                        e.target.value = "";
                                    }}
                                />
                            </label>
                            <span className="text-xs text-[var(--color-text-muted)]">{t("receipt.dragDrop")}</span>
                        </div>
                    )}

                    {scan && <ExtractionChecks checks={scan.checks} model={scan.model} escalated={scan.escalated} />}
                </CardContent>
            </Card>

            <Card>
                <CardContent className="grid gap-4 p-5 sm:grid-cols-2">
                    <h2 className="text-base font-semibold text-[var(--color-text-primary)] sm:col-span-2">{t("details")}</h2>
                    <Input id="expense-date" type="date" label={t("date")} value={values.date} onChange={set("date")} required />
                    <Input
                        id="expense-amount"
                        type="number"
                        inputMode="decimal"
                        label={t("amount")}
                        value={values.amount}
                        onChange={set("amount")}
                        placeholder="0"
                        min="0"
                        step="0.01"
                        required
                    />
                    <div className="sm:col-span-2">
                        <label htmlFor="expense-category" className={LABEL}>
                            {t("category")}
                        </label>
                        <select id="expense-category" className="input" value={values.categoryId} onChange={set("categoryId")} required>
                            <option value="">{t("chooseCategory")}</option>
                            {options.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {isUrdu && c.nameUrdu ? c.nameUrdu : c.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="sm:col-span-2">
                        <Input
                            id="expense-description"
                            label={t("description")}
                            value={values.description}
                            onChange={set("description")}
                            placeholder={t("descriptionPlaceholder")}
                            maxLength={200}
                            required
                        />
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardContent className="grid gap-4 p-5 sm:grid-cols-2">
                    <h2 className="text-base font-semibold text-[var(--color-text-primary)] sm:col-span-2">{t("payment")}</h2>
                    <div className="sm:col-span-2">
                        <Input
                            id="expense-vendor"
                            label={t("vendor")}
                            value={values.vendor}
                            onChange={set("vendor")}
                            placeholder={t("vendorPlaceholder")}
                            list="expense-vendors"
                            maxLength={120}
                            autoComplete="off"
                        />
                        <datalist id="expense-vendors">
                            {options.vendors.map((v) => (
                                <option key={v} value={v} />
                            ))}
                        </datalist>
                    </div>

                    <fieldset className="sm:col-span-2">
                        <legend className={LABEL}>{t("paymentMethod")}</legend>
                        <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[var(--color-bg-subtle)] p-1">
                            {PAYMENT_METHODS.map((m) => (
                                <label
                                    key={m}
                                    className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-[var(--color-primary)] ${
                                        values.paymentMethod === m
                                            ? "bg-[var(--color-bg-card)] text-[var(--color-text-primary)] shadow-sm"
                                            : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="paymentMethod"
                                        value={m}
                                        checked={values.paymentMethod === m}
                                        onChange={() => setValues((prev) => ({ ...prev, paymentMethod: m }))}
                                        className="sr-only"
                                    />
                                    {tExpenses(`methods.${m}`)}
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    {values.paymentMethod !== "CASH" &&
                        (options.bankAccounts.length > 0 ? (
                            <div>
                                <label htmlFor="expense-bank" className={LABEL}>
                                    {t("bankAccount")}
                                </label>
                                <select id="expense-bank" className="input" value={values.bankAccountId} onChange={set("bankAccountId")}>
                                    <option value="">{t("noBankAccount")}</option>
                                    {options.bankAccounts.map((a) => (
                                        <option key={a.id} value={a.id}>
                                            {a.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ) : (
                            <p className="self-end text-sm text-[var(--color-text-muted)]">{t("noBankAccounts")}</p>
                        ))}

                    <div className={values.paymentMethod === "CASH" ? "sm:col-span-2" : ""}>
                        <Input
                            id="expense-reference"
                            label={t("reference")}
                            value={values.reference}
                            onChange={set("reference")}
                            placeholder={t("referencePlaceholder")}
                            maxLength={100}
                        />
                    </div>

                    <div className="sm:col-span-2">
                        <label htmlFor="expense-notes" className={LABEL}>
                            {t("notes")}
                        </label>
                        <textarea
                            id="expense-notes"
                            className="input min-h-20"
                            value={values.notes}
                            onChange={set("notes")}
                            placeholder={t("notesPlaceholder")}
                            maxLength={1000}
                        />
                    </div>
                </CardContent>
            </Card>

            {duplicate && (
                <div role="alert" className="rounded-lg border border-[#F2D6A6] bg-[var(--color-warning-soft)] px-4 py-3 text-sm">
                    <p className="flex items-center gap-2 font-medium text-[var(--color-text-primary)]">
                        <AlertTriangle className="h-4 w-4 text-[var(--color-warning)]" aria-hidden="true" />
                        {t("duplicate.title")}
                    </p>
                    <p className="mt-1 text-[var(--color-text-secondary)]">
                        {t("duplicate.body", {
                            description: duplicate.vendor ? `${duplicate.description} (${duplicate.vendor})` : duplicate.description,
                            amount: formatPKR(duplicate.amount, locale),
                            date: new Date(duplicate.date).toLocaleDateString(isUrdu ? "ur-PK" : "en-PK", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                timeZone: "UTC",
                            }),
                        })}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3">
                        <Button type="button" size="sm" variant="secondary" disabled={isSubmitting} onClick={() => submit(true)}>
                            {t("duplicate.saveAnyway")}
                        </Button>
                        <Link href={`/expenses/${duplicate.id}/edit`} className="self-center text-[var(--color-primary)] hover:underline">
                            {t("duplicate.open")}
                        </Link>
                    </div>
                </div>
            )}

            {error && (
                <p role="alert" className="rounded-lg border border-[#F3C3BE] bg-[var(--color-error-soft)] px-3 py-2 text-sm text-[var(--color-error)]">
                    {error}
                </p>
            )}

            <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" onClick={() => router.back()}>
                    {tActions("cancel")}
                </Button>
                <Button type="submit" disabled={isSubmitting || isScanning}>
                    {isSubmitting ? t("saving") : tActions("save")}
                </Button>
            </div>
        </form>
    );
}
