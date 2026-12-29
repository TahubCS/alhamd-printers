import { describe, expect, it } from "vitest";
import { findPhotoIssue, measureSharpness, toGrey } from "@/lib/ai/photo-quality";

const W = 800, H = 1000;

/** A page with rows of pen-like strokes, optionally blurred and grainy. */
function page({ rows = 12, ink = 40, paper = 220, blur = 0, grain = 0 } = {}) {
    let grey = new Float32Array(W * H).fill(paper);
    for (let row = 0; row < rows; row++) {
        for (let x = 80; x < 700; x += 12) {
            for (let y = 0; y < 24; y++) {
                for (let w = 0; w < 3; w++) grey[(60 + row * 70 + y) * W + x + w + (y >> 2)] = ink;
            }
        }
    }
    for (let pass = 0; pass < 3 && blur; pass++) {
        for (const step of [1, W]) {
            const out = Float32Array.from(grey);
            for (let i = blur * step; i < grey.length - blur * step; i++) {
                let sum = 0;
                for (let k = -blur; k <= blur; k++) sum += grey[i + k * step];
                out[i] = sum / (2 * blur + 1);
            }
            grey = out;
        }
    }
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return grain ? grey.map((v) => v + (random() + random() - 1) * grain) : grey;
}
const issue = (grey: Float32Array, longSide = 4000) => findPhotoIssue(grey, W, H, longSide);

describe("findPhotoIssue", () => {
    it("accepts sharp pages, including nearly empty, faint and grainy ones", () => {
        expect(issue(page())).toBeNull();
        expect(issue(page({ rows: 1 }))).toBeNull();
        expect(issue(page({ ink: 150, paper: 210 }))).toBeNull();
        expect(issue(page({ grain: 15 }))).toBeNull();
    });

    it("catches blur, and is not fooled by camera grain", () => {
        expect(issue(page({ blur: 4 }))).toBe("blurry");
        expect(issue(page({ blur: 4, grain: 10 }))).toBe("blurry");
    });

    it("catches photos that are too dark, too bright or too small", () => {
        expect(issue(page({ ink: 10, paper: 50 }))).toBe("tooDark");
        expect(issue(new Float32Array(W * H).fill(255))).toBe("tooBright");
        expect(issue(page(), 640)).toBe("tooSmall");
    });

    it("has no sharpness for a page without writing", () => {
        expect(measureSharpness(new Float32Array(W * H).fill(200), W, H)).toBeNull();
    });

    it("weighs colours by brightness", () => {
        expect([...toGrey([255, 255, 255, 255, 0, 0, 0, 255])].map(Math.round)).toEqual([255, 0]);
    });
});
