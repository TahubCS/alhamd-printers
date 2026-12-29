/*
 * Quick check on a photo before it is sent to be read. It runs in the browser,
 * costs nothing, and catches the photos worth taking again. It advises only:
 * staff can always use the photo anyway.
 */

export type PhotoIssue = "tooSmall" | "tooDark" | "tooBright" | "blurry";

/** Photos are measured at this size, so the limits don't depend on the camera. */
export const MEASURE_LONG_SIDE = 1200;
/** Below this many pixels on the long side, handwriting is rarely readable. */
export const MIN_LONG_SIDE = 700;

const TILE = 40;
// A tile needs this much light/dark variation before it counts as writing
const MIN_CONTRAST = 8;
// Edge strength relative to contrast; see tests/unit/photo-quality.test.ts
const MIN_SHARPNESS = 0.12;
const DARK_PAPER = 70;
const WASHED_OUT_SHARE = 0.97;

/** Brightness (0-255) of each pixel in RGBA data. */
export function toGrey(rgba: ArrayLike<number>): Float32Array {
    const grey = new Float32Array(rgba.length / 4);
    for (let i = 0; i < grey.length; i++) {
        grey[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    }
    return grey;
}

/**
 * Sharpness of the writing: the photo is split into tiles, and in tiles that
 * contain writing the edge strength (Laplacian) is compared with the contrast.
 * Judging tiles separately means a mostly blank page is not mistaken for blur.
 * Returns null when no tile has enough contrast to contain writing.
 */
export function measureSharpness(grey: Float32Array, width: number, height: number): number | null {
    const tiles: { edges: number; variance: number }[] = [];
    for (let top = 1; top + TILE < height; top += TILE) {
        for (let left = 1; left + TILE < width; left += TILE) {
            let sum = 0, squares = 0, edges = 0;
            for (let y = top; y < top + TILE; y++) {
                for (let x = left; x < left + TILE; x++) {
                    const i = y * width + x;
                    const value = grey[i];
                    const edge = 4 * value - grey[i - 1] - grey[i + 1] - grey[i - width] - grey[i + width];
                    sum += value;
                    squares += value * value;
                    edges += edge * edge;
                }
            }
            const count = TILE * TILE;
            tiles.push({ edges: edges / count, variance: squares / count - (sum / count) ** 2 });
        }
    }
    if (tiles.length === 0) return null;

    // Camera grain looks like fine detail. Measure it on the emptiest part of the
    // page and take it off (grain of variance v adds 20v to the edge strength).
    tiles.sort((a, b) => a.edges - b.edges);
    const grain = tiles[Math.floor(tiles.length * 0.1)].edges;
    const scores = tiles
        .map((tile) => ({ edges: Math.max(0, tile.edges - grain), variance: tile.variance - grain / 20 }))
        .filter((tile) => tile.variance >= MIN_CONTRAST ** 2)
        .map((tile) => tile.edges / tile.variance);
    if (scores.length === 0) return null;
    scores.sort((a, b) => a - b);
    return scores[Math.floor(scores.length / 2)];
}

/** `originalLongSide` is the photo's own size; the pixels are the scaled copy. */
export function findPhotoIssue(grey: Float32Array, width: number, height: number, originalLongSide: number): PhotoIssue | null {
    if (originalLongSide < MIN_LONG_SIDE) return "tooSmall";

    const sorted = Float32Array.from(grey).sort();
    // Paper is the bright part of the photo, so judge the light there
    if (sorted[Math.floor(sorted.length * 0.9)] < DARK_PAPER) return "tooDark";

    const sharpness = measureSharpness(grey, width, height);
    if (sharpness === null) {
        const white = sorted.length - sorted.findIndex((value) => value >= 250);
        return sorted[sorted.length - 1] >= 250 && white / sorted.length > WASHED_OUT_SHARE ? "tooBright" : "blurry";
    }
    return sharpness < MIN_SHARPNESS ? "blurry" : null;
}

/** Null means no problem found, or a file the browser can't open (PDF, some HEIC). */
export async function checkPhoto(file: File): Promise<PhotoIssue | null> {
    if (!file.type.startsWith("image/")) return null;
    try {
        const bitmap = await createImageBitmap(file);
        const longSide = Math.max(bitmap.width, bitmap.height);
        const scale = Math.min(1, MEASURE_LONG_SIDE / longSide);
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return null;
        context.imageSmoothingQuality = "high";
        context.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();
        return findPhotoIssue(toGrey(context.getImageData(0, 0, width, height).data), width, height, longSide);
    } catch {
        return null;
    }
}
