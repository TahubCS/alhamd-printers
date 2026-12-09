import { describe, expect, it } from "vitest";
import { diffSnapshots, parseAuditChanges } from "@/lib/audit";

describe("audit snapshots", () => {
    it("lists only the fields that changed, in order", () => {
        const before = { date: "2026-11-05", amount: "18450.00", vendor: null, notes: "old" };
        const after = { date: "2026-11-05", amount: "18500.00", vendor: "Demo Electric", notes: "old" };
        expect(diffSnapshots(before, after)).toEqual([
            { field: "amount", from: "18450.00", to: "18500.00" },
            { field: "vendor", from: null, to: "Demo Electric" },
        ]);
    });

    it("describes a whole record against an empty snapshot", () => {
        expect(diffSnapshots({}, { amount: "10.00", notes: null })).toEqual([{ field: "amount", from: null, to: "10.00" }]);
    });

    it("reads stored changes defensively", () => {
        expect(parseAuditChanges(null)).toEqual([]);
        expect(parseAuditChanges([{ field: "amount", from: "1", to: "2" }, { field: 3 }, "x"])).toEqual([{ field: "amount", from: "1", to: "2" }]);
    });
});
