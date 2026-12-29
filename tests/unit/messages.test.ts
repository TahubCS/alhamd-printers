import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";

function keys(value: object, prefix = ""): string[] {
    return Object.entries(value).flatMap(([key, child]) =>
        typeof child === "object" && child !== null ? keys(child, `${prefix}${key}.`) : [`${prefix}${key}`]);
}

describe("translations", () => {
    it("has the same keys in English and Urdu", () => {
        expect(keys(ur).sort()).toEqual(keys(en).sort());
    });
});
