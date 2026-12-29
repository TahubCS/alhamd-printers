"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2, PackageCheck, Upload } from "lucide-react";
import { receivePurchaseOrder, scanSupplierChallan } from "@/actions/supplier";
import ExtractionChecks from "@/components/ai/ExtractionChecks";
import PhotoIssueNotice from "@/components/ai/PhotoIssueNotice";
import { usePhotoCheck } from "@/components/ai/usePhotoCheck";
import { Button } from "@/components/ui/Button";
import type { ExtractedChallanData } from "@/lib/ai/challan-checks";

interface ReceivableLine {
    id: string;
    description: string;
    remaining: number;
    stocked: boolean;
}

export default function ReceiveGoodsForm({ purchaseOrderId, lines, aiEnabled }: { purchaseOrderId: string; lines: ReceivableLine[]; aiEnabled: boolean }) {
    const t = useTranslations("suppliers");
    const router = useRouter();
    const open = lines.filter((line) => line.remaining > 0);
    const [quantities, setQuantities] = useState<Record<string, string>>(() =>
        Object.fromEntries(open.map((line) => [line.id, String(line.remaining)]))
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [scanning, setScanning] = useState(false);
    const [challan, setChallan] = useState<ExtractedChallanData | null>(null);

    const scan = async (file: File) => {
        setScanning(true);
        setError(null);
        setChallan(null);
        try {
            const formData = new FormData();
            formData.append("file", file);
            const result = await scanSupplierChallan(purchaseOrderId, formData);
            if (!result.success || !result.data) {
                setError(result.error ?? t("genericError"));
                return;
            }
            setChallan(result.data);
            setQuantities(Object.fromEntries(result.data.lines.map((line) => [line.itemId, line.quantity === null ? "" : String(line.quantity)])));
        } catch {
            setError(t("genericError"));
        } finally {
            setScanning(false);
        }
    };
    const photo = usePhotoCheck(scan);
    const readLine = (id: string) => challan?.lines.find((line) => line.itemId === id);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const result = await receivePurchaseOrder(
            purchaseOrderId,
            open.map((line) => ({ itemId: line.id, quantity: quantities[line.id] || 0 }))
        );
        setBusy(false);
        if (!result.success) {
            setError(result.error ?? t("genericError"));
            return;
        }
        router.refresh();
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-[var(--color-text-secondary)]">{t("receiveHint")}</p>
            {error && <p role="alert" className="rounded-lg border border-[#F3C3BE] bg-[var(--color-error-soft)] px-3 py-2 text-sm text-[var(--color-error)]">{error}</p>}
            {aiEnabled && (
                <div className="space-y-3">
                    <label className={`btn btn-secondary w-full focus-within:ring-2 focus-within:ring-[var(--color-accent-primary)] ${scanning ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
                        {scanning
                            ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            : <Upload className="h-4 w-4" aria-hidden="true" />}
                        {scanning ? t("scanningChallan") : t("scanChallan")}
                        <input
                            type="file"
                            className="sr-only"
                            accept="image/*,application/pdf"
                            disabled={scanning || busy}
                            onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = ""; // so a retake with the same name is noticed
                                if (file) photo.submit(file);
                            }}
                        />
                    </label>
                    <p className="text-xs text-[var(--color-text-muted)]">{t("scanChallanHint")}</p>
                    <PhotoIssueNotice issue={photo.issue} onUseAnyway={photo.useAnyway} />
                    {challan && <ExtractionChecks checks={challan.checks} model={challan.model} escalated={challan.escalated} />}
                </div>
            )}
            {open.map((line) => (
                <div key={line.id} className="space-y-2">
                    <label htmlFor={`receive-${line.id}`} className="block text-sm text-[var(--color-text-primary)]">
                        {line.description}
                        <span className="block text-xs text-[var(--color-text-muted)]">
                            {t("remaining", { count: line.remaining })}{line.stocked ? ` · ${t("addsToStock")}` : ""}
                            {readLine(line.id)?.printed && (
                                <span className="block">{t("challanSays")} <bdi>{readLine(line.id)?.printed}</bdi></span>
                            )}
                        </span>
                    </label>
                    <input
                        id={`receive-${line.id}`}
                        type="number"
                        min="0"
                        max={line.remaining}
                        step="1"
                        className="input"
                        // The challan could not give a usable number, so blank must not pass as zero
                        required={readLine(line.id)?.quantity === null}
                        value={quantities[line.id] ?? ""}
                        onChange={(e) => setQuantities((prev) => ({ ...prev, [line.id]: e.target.value }))}
                    />
                </div>
            ))}
            <Button type="submit" className="w-full" isLoading={busy} disabled={busy || scanning}>
                <PackageCheck className="h-4 w-4" aria-hidden="true" />
                {t("receiveGoods")}
            </Button>
        </form>
    );
}
