/**
 * Reporting periods as inclusive YYYY-MM-DD ranges. "Today" is taken in the
 * business's own time zone, so the month does not roll over at 5 a.m. in
 * Karachi when the server runs on UTC.
 */
export const BUSINESS_TIME_ZONE = "Asia/Karachi";

export interface Period {
    from: string;
    to: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | null | undefined): value is string {
    if (!value || !ISO_DATE.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Today's date in the business time zone. */
export function todayIso(now = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function iso(year: number, monthIndex: number, day: number): string {
    return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

function parts(date: string) {
    const [year, month] = date.split("-").map(Number);
    return { year, monthIndex: month - 1 };
}

/** The calendar month containing `date`. */
export function monthPeriod(date: string): Period {
    const { year, monthIndex } = parts(date);
    return { from: iso(year, monthIndex, 1), to: iso(year, monthIndex + 1, 0) };
}

/** Pakistan's financial year (1 July to 30 June) containing `date`. */
export function financialYearPeriod(date: string): Period {
    const { year, monthIndex } = parts(date);
    const start = monthIndex >= 6 ? year : year - 1;
    return { from: iso(start, 6, 1), to: iso(start + 1, 5, 30) };
}

/** True when the period is exactly one calendar month. */
export function isWholeMonth(period: Period): boolean {
    const month = monthPeriod(period.from);
    return month.from === period.from && month.to === period.to;
}

/** The calendar month `delta` months away from the month containing `date`. */
export function shiftMonth(date: string, delta: number): Period {
    const { year, monthIndex } = parts(date);
    return monthPeriod(iso(year, monthIndex + delta, 1));
}

/** Period from query parameters; this month when they are missing or invalid. */
export function resolvePeriod(params: { from?: string; to?: string }, today = todayIso()): Period {
    const { from, to } = params;
    if (isIsoDate(from) && isIsoDate(to)) return from <= to ? { from, to } : { from: to, to: from };
    return monthPeriod(today);
}

/** Database bounds for a period. Dates are stored at UTC midnight. */
export function periodBounds(period: Period): { gte: Date; lte: Date } {
    return { gte: new Date(`${period.from}T00:00:00.000Z`), lte: new Date(`${period.to}T23:59:59.999Z`) };
}
