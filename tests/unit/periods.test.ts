import { describe, expect, it } from "vitest";
import { financialYearPeriod, isIsoDate, isWholeMonth, monthPeriod, periodBounds, resolvePeriod, shiftMonth, todayIso } from "@/lib/periods";

describe("reporting periods", () => {
    it("takes today in Karachi, not UTC", () => {
        // 21:30 UTC on 30 November is already 1 December in Karachi
        expect(todayIso(new Date("2026-11-30T21:30:00Z"))).toBe("2026-12-01");
        expect(todayIso(new Date("2026-11-30T12:00:00Z"))).toBe("2026-11-30");
    });

    it("builds calendar months, including February and year ends", () => {
        expect(monthPeriod("2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
        expect(shiftMonth("2026-12-15", 1)).toEqual({ from: "2027-01-01", to: "2027-01-31" });
        expect(shiftMonth("2026-01-31", -1)).toEqual({ from: "2025-12-01", to: "2025-12-31" });
        expect(isWholeMonth({ from: "2026-11-01", to: "2026-11-30" })).toBe(true);
        expect(isWholeMonth({ from: "2026-11-01", to: "2026-11-29" })).toBe(false);
    });

    it("uses Pakistan's July to June financial year", () => {
        expect(financialYearPeriod("2026-12-07")).toEqual({ from: "2026-07-01", to: "2027-06-30" });
        expect(financialYearPeriod("2026-06-30")).toEqual({ from: "2025-07-01", to: "2026-06-30" });
        expect(financialYearPeriod("2026-07-01")).toEqual({ from: "2026-07-01", to: "2027-06-30" });
    });

    it("falls back to this month for missing or invalid ranges and orders reversed ones", () => {
        expect(resolvePeriod({}, "2026-12-07")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
        expect(resolvePeriod({ from: "2026-02-30", to: "2026-03-01" }, "2026-12-07")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
        expect(resolvePeriod({ from: "2026-10-31", to: "2026-10-01" })).toEqual({ from: "2026-10-01", to: "2026-10-31" });
        expect(isIsoDate("2026-13-01")).toBe(false);
    });

    it("covers whole days in the database bounds", () => {
        const { gte, lte } = periodBounds({ from: "2026-11-01", to: "2026-11-30" });
        expect(gte.toISOString()).toBe("2026-11-01T00:00:00.000Z");
        expect(lte.toISOString()).toBe("2026-11-30T23:59:59.999Z");
    });
});
