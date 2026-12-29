"use client";

import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import type { PhotoIssue } from "@/lib/ai/photo-quality";

/** Asks for a better photo before anything is sent to be read. */
export default function PhotoIssueNotice({ issue, onUseAnyway }: { issue: PhotoIssue | null; onUseAnyway: () => void }) {
    const t = useTranslations("photoCheck");
    if (!issue) return null;
    return (
        <div role="alert" className="w-full rounded-lg border border-[#F2D6A6] bg-[var(--color-warning-soft)] px-4 py-3 text-start text-sm text-[var(--color-text-primary)]">
            <p className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-warning)]" aria-hidden="true" />
                {t(issue)}
            </p>
            <p className="mt-1">{t("retake")}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onUseAnyway}>{t("useAnyway")}</Button>
        </div>
    );
}
