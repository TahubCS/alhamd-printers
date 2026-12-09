import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import type { AuditChange } from "@/lib/audit";
import { BUSINESS_TIME_ZONE } from "@/lib/periods";
import { formatPKR } from "@/lib/utils";

export type AuditActionValue = "CREATE" | "UPDATE" | "DELETE";

const ACTION_BADGE = { CREATE: "success", UPDATE: "default", DELETE: "danger" } as const;

/** When a change was made, in the business's time zone. */
export function formatAuditTime(date: Date | string, locale: string) {
    return new Date(date).toLocaleString(locale === "ur" ? "ur-PK" : "en-PK", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: BUSINESS_TIME_ZONE,
    });
}

export function AuditActionBadge({ action }: { action: AuditActionValue }) {
    const t = useTranslations("expenses.history");
    return <Badge variant={ACTION_BADGE[action]}>{t(`actions.${action}`)}</Badge>;
}

/** Field-by-field list of what an edit changed; for a deletion, what the expense held. */
export function ChangeList({ changes, locale }: { changes: AuditChange[]; locale: string }) {
    const t = useTranslations("expenses");
    const display = (field: string, value: string | null) => {
        if (value === null || value === "") return <span className="text-[var(--color-text-muted)]">{t("history.empty")}</span>;
        switch (field) {
            case "amount":
            case "taxAmount":
                return formatPKR(Number(value), locale, 2);
            case "taxRate":
                return `${value}%`;
            case "paymentMethod":
                return t.has(`methods.${value}`) ? t(`methods.${value}`) : value;
            case "pettyCash":
                return value === "yes" ? t("history.yes") : t("history.no");
            case "date":
                return new Date(`${value}T00:00:00Z`).toLocaleDateString(locale === "ur" ? "ur-PK" : "en-PK", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                });
            default:
                return value;
        }
    };
    const label = (field: string) => (t.has(`history.fields.${field}`) ? t(`history.fields.${field}`) : field);

    return (
        <ul className="space-y-1 text-sm">
            {changes.map((c) => (
                <li key={c.field} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[var(--color-text-secondary)]">{label(c.field)}:</span>
                    {c.from !== null && (
                        <>
                            <span className="text-[var(--color-text-muted)] line-through decoration-[var(--color-text-muted)]">{display(c.field, c.from)}</span>
                            <ArrowRight className="h-3.5 w-3.5 self-center text-[var(--color-text-muted)] rtl:rotate-180" aria-label={t("history.changedTo")} />
                        </>
                    )}
                    <span className="text-[var(--color-text-primary)]">{display(c.field, c.to)}</span>
                </li>
            ))}
        </ul>
    );
}

interface Entry {
    id: string;
    action: AuditActionValue;
    username: string | null;
    createdAt: Date;
    changes: AuditChange[];
}

/** Every recorded change to one expense, newest first. */
export default function ExpenseHistory({ entries, locale }: { entries: Entry[]; locale: string }) {
    const t = useTranslations("expenses.history");
    return (
        <Card className="mt-6 p-5">
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{t("title")}</h2>
            {entries.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--color-text-muted)]">{t("noHistory")}</p>
            ) : (
                <ol className="mt-4 space-y-4 border-s border-[var(--color-divider)] ps-4">
                    {entries.map((e) => (
                        <li key={e.id}>
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <AuditActionBadge action={e.action} />
                                <span className="text-[var(--color-text-secondary)]">{formatAuditTime(e.createdAt, locale)}</span>
                                {e.username && <span className="text-[var(--color-text-muted)]">· {t("by", { name: e.username })}</span>}
                            </div>
                            {e.action === "UPDATE" && e.changes.length > 0 && (
                                <div className="mt-2">
                                    <ChangeList changes={e.changes} locale={locale} />
                                </div>
                            )}
                        </li>
                    ))}
                </ol>
            )}
        </Card>
    );
}
