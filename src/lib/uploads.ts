/** File types accepted for scanned documents and stored receipts. */
export const SUPPORTED_MIME_TYPES = new Set([
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
]);

// Inline AI requests are capped at 20 MB in total, base64 inflates by a third
export const MAX_UPLOAD_BYTES = 14 * 1024 * 1024;
