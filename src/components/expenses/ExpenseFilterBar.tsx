"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { financialYearPeriod, isWholeMonth, monthPeriod, shiftMonth, type Period } from "@/lib/periods";
import { METHOD_FILTERS, TAX_FILTERS, type MethodFilter, type TaxFilter } from "@/lib/expenses";

interface Props {
    period: Period;
    categoryId: string | null;
    method: MethodFilter | null;
    tax: TaxFilter | null;
    search: string | null;
    today: string;
    locale: string;
    categories: { id: string; name: string; nameUrdu: string | null; isActive: boolean }[];
}

type Preset = "thisMonth" | "lastMonth" | "financialYear" | "custom";

function samePeriod(a: Period, b: Period) {
    return a.from === b.from && a.to === b.to;
}

export default function ExpenseFilterBar({ period, categoryId, method, tax, search, today, locale, categories }: Props) {
    const t = useTranslations("expenses");
    const router = useRouter();
    const isUrdu = locale === "ur";

    const presets: Record<Exclude<Preset, "custom">, Period> = {
        thisMonth: monthPeriod(today),
        lastMonth: shiftMonth(today, -1),
        financialYear: financialYearPeriod(today),
    };
    const activePreset = (Object.keys(presets) as Exclude<Preset, "custom">[]).find((key) => samePeriod(presets[key], period));
    const [showCustom, setShowCustom] = useState(!activePreset && !isWholeMonth(period));
    const [from, setFrom] = useState(period.from);
    const [to, setTo] = useState(period.to);
    const [query, setQuery] = useState(search ?? "");

    const go = (next: { period?: Period; categoryId?: string | null; method?: string | null; tax?: string | null; search?: string | null }) => {
        const p = next.period ?? period;
        const params = new URLSearchParams({ from: p.from, to: p.to });
        const category = next.categoryId !== undefined ? next.categoryId : categoryId;
        const m = next.method !== undefined ? next.method : method;
        const x = next.tax !== undefined ? next.tax : tax;
        const q = next.search !== undefined ? next.search : search;
        if (category) params.set("category", category);
        if (m) params.set("method", m);
        if (x) params.set("tax", x);
        if (q) params.set("q", q);
        router.push(`/expenses?${params.toString()}`);
    };

    const monthLabel = new Date(`${period.from}T00:00:00Z`).toLocaleDateString(isUrdu ? "ur-PK" : "en-PK", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
    });
    const hasFilters = Boolean(categoryId || method || tax || search);

    const presetButton = (key: Preset, label: string) => {
        const active = key === "custom" ? showCustom : activePreset === key && !showCustom;
        return (
            <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                    if (key === "custom") {
                        setShowCustom(true);
                        return;
                    }
                    setShowCustom(false);
                    go({ period: presets[key] });
                }}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                        ? "bg-[var(--color-bg-card)] text-[var(--color-text-primary)] shadow-sm"
                        : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                }`}
            >
                {label}
            </button>
        );
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                    role="group"
                    aria-label={t("period.label")}
                    className="inline-flex w-fit flex-wrap gap-1 rounded-lg bg-[var(--color-bg-subtle)] p-1"
                >
                    {presetButton("thisMonth", t("period.thisMonth"))}
                    {presetButton("lastMonth", t("period.lastMonth"))}
                    {presetButton("financialYear", t("period.financialYear"))}
                    {presetButton("custom", t("period.custom"))}
                </div>

                {isWholeMonth(period) && !showCustom && (
                    <div className="flex items-center gap-1">
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={t("period.previousMonth")}
                            title={t("period.previousMonth")}
                            onClick={() => go({ period: shiftMonth(period.from, -1) })}
                        >
                            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                        </Button>
                        <span className="min-w-36 text-center text-sm font-semibold text-[var(--color-text-primary)]" aria-live="polite">
                            {monthLabel}
                        </span>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={t("period.nextMonth")}
                            title={t("period.nextMonth")}
                            onClick={() => go({ period: shiftMonth(period.from, 1) })}
                        >
                            <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                        </Button>
                    </div>
                )}
            </div>

            {showCustom && (
                <form
                    className="flex flex-wrap items-end gap-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (from && to) go({ period: from <= to ? { from, to } : { from: to, to: from } });
                    }}
                >
                    <div className="w-40">
                        <Input id="expense-from" type="date" label={t("period.from")} value={from} onChange={(e) => setFrom(e.target.value)} required />
                    </div>
                    <div className="w-40">
                        <Input id="expense-to" type="date" label={t("period.to")} value={to} onChange={(e) => setTo(e.target.value)} required />
                    </div>
                    <Button type="submit" variant="secondary">
                        {t("period.apply")}
                    </Button>
                </form>
            )}

            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_2fr_auto] lg:items-end">
                <div>
                    <label htmlFor="expense-category-filter" className="mb-1.5 block text-[13px] font-medium text-[var(--color-text-primary)]">
                        {t("filters.category")}
                    </label>
                    <select
                        id="expense-category-filter"
                        className="input"
                        value={categoryId ?? ""}
                        onChange={(e) => go({ categoryId: e.target.value || null })}
                    >
                        <option value="">{t("filters.allCategories")}</option>
                        {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                                {isUrdu && c.nameUrdu ? c.nameUrdu : c.name}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label htmlFor="expense-method-filter" className="mb-1.5 block text-[13px] font-medium text-[var(--color-text-primary)]">
                        {t("filters.method")}
                    </label>
                    <select
                        id="expense-method-filter"
                        className="input"
                        value={method ?? ""}
                        onChange={(e) => go({ method: e.target.value || null })}
                    >
                        <option value="">{t("filters.allMethods")}</option>
                        {METHOD_FILTERS.map((m) => (
                            <option key={m} value={m}>
                                {m === "PETTY_CASH" ? t("filters.pettyCash") : t(`methods.${m}`)}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label htmlFor="expense-tax-filter" className="mb-1.5 block text-[13px] font-medium text-[var(--color-text-primary)]">
                        {t("filters.tax")}
                    </label>
                    <select id="expense-tax-filter" className="input" value={tax ?? ""} onChange={(e) => go({ tax: e.target.value || null })}>
                        <option value="">{t("filters.anyTax")}</option>
                        {TAX_FILTERS.map((x) => (
                            <option key={x} value={x}>
                                {t(`filters.taxOptions.${x}`)}
                            </option>
                        ))}
                    </select>
                </div>
                <form
                    role="search"
                    className="sm:col-span-3 lg:col-span-1"
                    onSubmit={(e) => {
                        e.preventDefault();
                        go({ search: query.trim() || null });
                    }}
                >
                    <label htmlFor="expense-search" className="mb-1.5 block text-[13px] font-medium text-[var(--color-text-primary)]">
                        {t("filters.search")}
                    </label>
                    <div className="relative">
                        <Search
                            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]"
                            aria-hidden="true"
                        />
                        <input
                            id="expense-search"
                            type="search"
                            className="input"
                            style={{ paddingInlineStart: "2.25rem" }}
                            value={query}
                            placeholder={t("filters.searchPlaceholder")}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                    </div>
                </form>
                {hasFilters && (
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                            setQuery("");
                            go({ categoryId: null, method: null, tax: null, search: null });
                        }}
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                        {t("filters.clear")}
                    </Button>
                )}
            </div>
        </div>
    );
}
