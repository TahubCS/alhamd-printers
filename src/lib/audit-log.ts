import { cookies } from "next/headers";
import type { Prisma } from "@prisma/client";
import { SESSION_COOKIE, sessionFromCookie } from "@/lib/auth/session";
import type { AuditChange } from "@/lib/audit";

/** The signed-in user, or null outside a request (scripts and tests). */
export async function currentUsername(): Promise<string | null> {
    try {
        const store = await cookies();
        return (await sessionFromCookie(store.get(SESSION_COOKIE)?.value))?.username ?? null;
    } catch {
        return null;
    }
}

export interface AuditEntry {
    entityType: "Expense";
    entityId: string;
    action: "CREATE" | "UPDATE" | "DELETE";
    username: string | null;
    summary: string;
    changes?: AuditChange[];
}

/** Written inside the same transaction as the change, so history cannot drift from the data. */
export async function recordAudit(tx: Prisma.TransactionClient, entry: AuditEntry) {
    await tx.auditLog.create({
        data: {
            entityType: entry.entityType,
            entityId: entry.entityId,
            action: entry.action,
            username: entry.username,
            summary: entry.summary.slice(0, 300),
            changes: entry.changes ? (entry.changes as unknown as Prisma.InputJsonValue) : undefined,
        },
    });
}
