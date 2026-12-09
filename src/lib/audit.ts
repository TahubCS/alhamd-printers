// Change history: what a record looked like before and after an edit.
// Pure, so the comparison can be unit tested without a database.

/** A record flattened to display values, keyed by field name. */
export type AuditSnapshot = Record<string, string | null>;

export interface AuditChange {
    field: string;
    from: string | null;
    to: string | null;
}

/** Fields whose value differs, in the order of the `after` snapshot. */
export function diffSnapshots(before: AuditSnapshot, after: AuditSnapshot): AuditChange[] {
    const changes: AuditChange[] = [];
    for (const field of Object.keys(after)) {
        const from = before[field] ?? null;
        const to = after[field] ?? null;
        if (from !== to) changes.push({ field, from, to });
    }
    return changes;
}

/** Reads the changes stored on an audit entry, ignoring anything malformed. */
export function parseAuditChanges(value: unknown): AuditChange[] {
    if (!Array.isArray(value)) return [];
    return value.filter(
        (c): c is AuditChange =>
            typeof c === "object" &&
            c !== null &&
            typeof (c as AuditChange).field === "string" &&
            ((c as AuditChange).from === null || typeof (c as AuditChange).from === "string") &&
            ((c as AuditChange).to === null || typeof (c as AuditChange).to === "string")
    );
}
