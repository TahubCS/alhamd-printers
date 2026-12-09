import { getTranslations } from "next-intl/server";
import { Copy, Download, History, Paperclip, Pencil, Plus } from "lucide-react";
import { getExpenses } from "@/actions/expense";
import { getExpenseCategories } from "@/actions/expense-category";
import PageHeader from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import DeleteExpenseButton from "@/components/expenses/DeleteExpenseButton";
import ExpenseFilterBar from "@/components/expenses/ExpenseFilterBar";
import { Link } from "@/i18n/navigation";
import { EXPENSES_PAGE_SIZE, expenseFilterParams, parseExpenseFilters } from "@/lib/expenses";
import { todayIso } from "@/lib/periods";
import { formatPKR } from "@/lib/utils";

export const dynamic = "force-dynamic";

interface PageProps {
    params: Promise<{ locale: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const DAY_MS = 86_400_000;

export default async function ExpensesPage({ params, searchParams }: PageProps) {
    const { locale } = await params;
    const t = await getTranslations("expenses");
    const today = todayIso();
    const filters = parseExpenseFilters(await searchParams, today);
    const isUrdu = locale === "ur";

    const [result, { data: categories = [] }] = await Promise.all([getExpenses(filters), getExpenseCategories()]);
    if (!result.success) throw new Error(result.error);
    const { expenses, total, count, pageCount, byCategory, salesTax, pettyCash } = result.data;

    const categoryName = (c: { name: string; nameUrdu: string | null }) => (isUrdu && c.nameUrdu ? c.nameUrdu : c.name);
    const dateText = (date: Date | string, options: Intl.DateTimeFormatOptions) =>
        new Date(date).toLocaleDateString(isUrdu ? "ur-PK" : "en-PK", { ...options, timeZone: "UTC" });
    const periodText = `${dateText(`${filters.period.from}T00:00:00Z`, { day: "numeric", month: "short", year: "numeric" })} – ${dateText(
        `${filters.period.to}T00:00:00Z`,
        { day: "numeric", month: "short", year: "numeric" }
    )}`;

    // Average over the days that have happened so far, so a month in progress is not diluted
    const lastCounted = filters.period.to < today ? filters.period.to : today;
    const days = Math.max(1, Math.round((Date.parse(lastCounted) - Date.parse(filters.period.from)) / DAY_MS) + 1);
    const largest = byCategory.length > 0 ? byCategory[0].total : 0;
    const percent = (value: number) => (total > 0 ? Math.round((value / total) * 100) : 0);

    const filterHref = (overrides: Parameters<typeof expenseFilterParams>[1]) =>
        `/expenses?${expenseFilterParams(filters, { page: 1, ...overrides }).toString()}`;
    const exportHref = `/api/expenses/export?${expenseFilterParams(filters, { page: 1 }).toString()}`;
    const firstRow = (filters.page - 1) * EXPENSES_PAGE_SIZE + 1;

    return (
        <div className="animate-fade-in">
            <PageHeader
                title={t("title")}
                subtitle={t("subtitle")}
                actions={
                    <>
                        <Link href="/expenses/activity">
                            <Button variant="ghost">
                                <History className="h-4 w-4" aria-hidden="true" />
                                {t("activity.link")}
                            </Button>
                        </Link>
                        <a href={exportHref} download>
                            <Button variant="secondary">
                                <Download className="h-4 w-4" aria-hidden="true" />
                                {t("exportCsv")}
                            </Button>
                        </a>
                        <Link href="/expenses/new">
                            <Button>
                                <Plus className="h-4 w-4" aria-hidden="true" />
                                {t("newExpense")}
                            </Button>
                        </Link>
                    </>
                }
            />

            <Card className="mb-6 p-4 sm:p-5">
                <ExpenseFilterBar
                    key={expenseFilterParams(filters).toString()}
                    period={filters.period}
                    categoryId={filters.categoryId}
                    method={filters.method}
                    tax={filters.tax}
                    search={filters.search}
                    today={today}
                    locale={locale}
                    categories={categories}
                />
            </Card>

            <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="stat-card">
                    <p className="text-sm text-[var(--color-text-secondary)]">{t("summary.total")}</p>
                    <p className="stat-value mt-1 text-[var(--color-text-primary)]">{formatPKR(total, locale)}</p>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">{periodText}</p>
                </div>
                <div className="stat-card">
                    <p className="text-sm text-[var(--color-text-secondary)]">{t("summary.average")}</p>
                    <p className="stat-value mt-1 text-[var(--color-text-primary)]">{formatPKR(Math.round(total / days), locale)}</p>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                        {t("summary.count", { count })} · {t("summary.days", { days })}
                    </p>
                </div>
                <Link href={filterHref({ tax: "with" })} className="stat-card block hover:border-[var(--color-primary)]">
                    <p className="text-sm text-[var(--color-text-secondary)]">{t("summary.salesTax")}</p>
                    <p className="stat-value mt-1 text-[var(--color-text-primary)]">{formatPKR(salesTax.tax, locale, 2)}</p>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                        {t("summary.taxBills", { count: salesTax.count })}
                        {salesTax.count > 0 && ` · ${t("summary.billed", { amount: formatPKR(salesTax.billed, locale) })}`}
                    </p>
                </Link>
                <Link href={filterHref({ method: "PETTY_CASH" })} className="stat-card block hover:border-[var(--color-primary)]">
                    <p className="text-sm text-[var(--color-text-secondary)]">{t("summary.pettyCash")}</p>
                    <p className="stat-value mt-1 text-[var(--color-text-primary)]">{formatPKR(pettyCash.total, locale)}</p>
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">{t("summary.payments", { count: pettyCash.count })}</p>
                </Link>
            </div>

            {byCategory.length > 1 && !filters.categoryId && (
                <Card className="mb-6 p-4 sm:p-5">
                    <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{t("byCategory.title")}</h2>
                    <p className="mb-4 mt-1 text-sm text-[var(--color-text-secondary)]">{t("byCategory.subtitle")}</p>
                    <ul className="space-y-3">
                        {byCategory.map((c) => (
                            <li key={c.categoryId}>
                                <Link
                                    href={filterHref({ categoryId: c.categoryId })}
                                    className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-md sm:grid-cols-[15rem_minmax(0,1fr)_11rem]"
                                    title={`${t("byCategory.showOnly", { name: categoryName(c) })} · ${t("byCategory.entries", { count: c.count })}`}
                                >
                                    <span className="min-w-0 truncate text-sm text-[var(--color-text-primary)] group-hover:underline">{categoryName(c)}</span>
                                    <span className="col-span-2 row-start-2 h-2 rounded-full bg-[var(--color-bg-subtle)] sm:col-span-1 sm:row-start-auto" aria-hidden="true">
                                        <span
                                            className="block h-2 rounded-full bg-[var(--color-primary)] opacity-85 group-hover:opacity-100"
                                            style={{ width: `${Math.max(1, (c.total / largest) * 100)}%` }}
                                        />
                                    </span>
                                    <span className="text-end text-sm tabular-nums text-[var(--color-text-primary)]">
                                        {formatPKR(c.total, locale)}
                                        <span className="ms-2 inline-block w-9 text-xs text-[var(--color-text-muted)]">{percent(c.total)}%</span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </Card>
            )}

            <Card className="overflow-hidden">
                <CardContent className="p-0">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-28">{t("table.date")}</TableHead>
                                <TableHead>{t("table.description")}</TableHead>
                                <TableHead>{t("table.category")}</TableHead>
                                <TableHead>{t("table.paidVia")}</TableHead>
                                <TableHead className="text-end">{t("table.amount")}</TableHead>
                                <TableHead className="text-end">{t("table.actions")}</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {expenses.length > 0 ? (
                                expenses.map((e) => (
                                    <TableRow key={e.id}>
                                        <TableCell className="whitespace-nowrap text-[var(--color-text-secondary)]">
                                            {dateText(e.date, { day: "numeric", month: "short", year: "numeric" })}
                                        </TableCell>
                                        <TableCell className="min-w-56">
                                            <div className="font-medium text-[var(--color-text-primary)]">{e.description}</div>
                                            {(e.vendor || e.reference) && (
                                                <div className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                                                    {[e.vendor, e.reference].filter(Boolean).join(" · ")}
                                                </div>
                                            )}
                                            {e.notes && <div className="mt-0.5 line-clamp-1 text-xs italic text-[var(--color-text-muted)]">{e.notes}</div>}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-[var(--color-text-secondary)]">{categoryName(e.category)}</TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            <div className="flex items-center gap-2 text-[var(--color-text-secondary)]">
                                                {t(`methods.${e.paymentMethod}`)}
                                                {e.isPettyCash && <Badge variant="secondary">{t("table.pettyCash")}</Badge>}
                                            </div>
                                            {e.bankAccount && <div className="text-xs text-[var(--color-text-muted)]" dir="ltr">{e.bankAccount}</div>}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-end">
                                            <div className="font-semibold tabular-nums text-[var(--color-text-primary)]">{formatPKR(e.amount, locale)}</div>
                                            {e.taxRate !== null && (
                                                <div className="text-xs tabular-nums text-[var(--color-text-muted)]">
                                                    {t("table.inclTax", { rate: e.taxRate, amount: formatPKR(e.taxAmount, locale, 2) })}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex items-center justify-end gap-1">
                                                {e.hasReceipt ? (
                                                    <a
                                                        href={`/api/expenses/${e.id}/receipt`}
                                                        target="_blank"
                                                        rel="noopener"
                                                        aria-label={t("table.viewReceipt")}
                                                        title={t("table.viewReceipt")}
                                                    >
                                                        <Button size="sm" variant="ghost" tabIndex={-1}>
                                                            <Paperclip className="h-4 w-4" aria-hidden="true" />
                                                        </Button>
                                                    </a>
                                                ) : (
                                                    <span className="inline-block w-9" aria-hidden="true" />
                                                )}
                                                <Link href={`/expenses/${e.id}/edit`} aria-label={t("table.edit")} title={t("table.edit")}>
                                                    <Button size="sm" variant="ghost" tabIndex={-1}>
                                                        <Pencil className="h-4 w-4" aria-hidden="true" />
                                                    </Button>
                                                </Link>
                                                <Link href={`/expenses/new?copy=${e.id}`} aria-label={t("table.recordAgain")} title={t("table.recordAgain")}>
                                                    <Button size="sm" variant="ghost" tabIndex={-1}>
                                                        <Copy className="h-4 w-4" aria-hidden="true" />
                                                    </Button>
                                                </Link>
                                                <DeleteExpenseButton expenseId={e.id} />
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-12 text-center">
                                        <p className="font-medium text-[var(--color-text-primary)]">{t("noExpenses")}</p>
                                        <p className="mt-1 text-sm text-[var(--color-text-muted)]">{t("noExpensesHint")}</p>
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
                {count > 0 && (
                    <div className="flex flex-col gap-3 border-t border-[var(--color-divider)] px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-[var(--color-text-secondary)]">
                            {t("pagination.showing", { start: firstRow, end: firstRow + expenses.length - 1, total: count })}
                        </span>
                        <div className="flex items-center gap-4">
                            <span className="text-[var(--color-text-secondary)]">
                                {t("table.periodTotal")}:{" "}
                                <strong className="tabular-nums text-[var(--color-text-primary)]">{formatPKR(total, locale)}</strong>
                            </span>
                            {pageCount > 1 && (
                                <div className="flex gap-2">
                                    {filters.page > 1 ? (
                                        <Link href={`/expenses?${expenseFilterParams(filters, { page: filters.page - 1 }).toString()}`}>
                                            <Button size="sm" variant="outline">{t("pagination.previous")}</Button>
                                        </Link>
                                    ) : (
                                        <Button size="sm" variant="outline" disabled>{t("pagination.previous")}</Button>
                                    )}
                                    {filters.page < pageCount ? (
                                        <Link href={`/expenses?${expenseFilterParams(filters, { page: filters.page + 1 }).toString()}`}>
                                            <Button size="sm" variant="outline">{t("pagination.next")}</Button>
                                        </Link>
                                    ) : (
                                        <Button size="sm" variant="outline" disabled>{t("pagination.next")}</Button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </Card>
        </div>
    );
}
