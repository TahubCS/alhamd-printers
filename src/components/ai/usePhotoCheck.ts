"use client";

import { useState } from "react";
import { checkPhoto, type PhotoIssue } from "@/lib/ai/photo-quality";

/** Holds back a photo that looks unreadable until the person decides what to do with it. */
export function usePhotoCheck(onAccept: (file: File) => void) {
    const [held, setHeld] = useState<{ file: File; issue: PhotoIssue } | null>(null);

    return {
        issue: held?.issue ?? null,
        submit: async (file: File) => {
            setHeld(null);
            const issue = await checkPhoto(file);
            if (issue) setHeld({ file, issue });
            else onAccept(file);
        },
        useAnyway: () => {
            if (!held) return;
            setHeld(null);
            onAccept(held.file);
        },
    };
}
