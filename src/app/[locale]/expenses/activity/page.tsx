import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { getExpenseActivity } from "@/actions/expense";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AuditActionBadge, ChangeList, formatAuditTime } from "@/components/expenses/ExpenseHistory";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

interface PageProps {
    params: Promise<{ locale: string }>;
    searchParams: Promise<{ page?: string }>;
}

export default async function ExpenseActivityPage({ params, searchParams }: PageProps) {
    const { locale } = await params;
    const requested = Number.parseInt((await searchParams).page ?? "", 10);
    const page = Number.isFinite(requested) && requested > 1 ? requested : 1;
    const t = await getTranslations("expenses.activity");
    const tHistory = await getTranslations("expenses.history");

    const result = await getExpenseActivity(page);
    if (!result.success) throw new Error(result.error);
    const { entries, pageCount } = result.data;

    return (
        <div className="mx-auto max-w-4xl animate-fade-in">
            <PageHeader
                title={t("title")}
                subtitle={t("subtitle")}
                actions={
                    <Link href="/expenses">
                        <Button variant="secondary">
                            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                            {t("back")}
                        </Button>
                    </Link>
                }
            />

            <Card className="divide-y divide-[var(--color-divider)]">
                {entries.length === 0 ? (
                    <p className="p-8 text-center text-sm text-[var(--color-text-muted)]">{t("empty")}</p>
                ) : (
                    entries.map((e) => (
                        <div key={e.id} className="p-4 sm:p-5">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <AuditActionBadge action={e.action} />
                                <span className="text-[var(--color-text-secondary)]">{formatAuditTime(e.createdAt, locale)}</span>
                                {e.username && <span className="text-[var(--color-text-muted)]">· {tHistory("by", { name: e.username })}</span>}
                            </div>
                            <p className="mt-2 font-medium text-[var(--color-text-primary)]">
                                {e.exists ? (
                                    <Link href={`/expenses/${e.expenseId}/edit`} className="hover:underline">
                                        {e.summary}
                                    </Link>
                                ) : (
                                    e.summary
                                )}
                            </p>
                            {e.changes.length > 0 && (
                                <details className="mt-2" open={e.action === "UPDATE"}>
                                    <summary className="cursor-pointer text-sm text-[var(--color-primary)]">
                                        {e.action === "DELETE" ? t("deletedDetails") : t("changes", { count: e.changes.length })}
                                    </summary>
                                    <div className="mt-2">
                                        <ChangeList changes={e.changes} locale={locale} />
                                    </div>
                                </details>
                            )}
                        </div>
                    ))
                )}
            </Card>

            {pageCount > 1 && (
                <div className="mt-4 flex justify-end gap-2">
                    {page > 1 ? (
                        <Link href={`/expenses/activity?page=${page - 1}`}>
                            <Button size="sm" variant="outline">{t("newer")}</Button>
                        </Link>
                    ) : (
                        <Button size="sm" variant="outline" disabled>{t("newer")}</Button>
                    )}
                    {page < pageCount ? (
                        <Link href={`/expenses/activity?page=${page + 1}`}>
                            <Button size="sm" variant="outline">{t("older")}</Button>
                        </Link>
                    ) : (
                        <Button size="sm" variant="outline" disabled>{t("older")}</Button>
                    )}
                </div>
            )}
        </div>
    );
}
