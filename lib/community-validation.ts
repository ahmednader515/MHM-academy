import { z } from "zod";

// Restrict links to actual Drive files; never accept lookalike domains or scripts.
export function normalizeLibraryUrl(value: string): string | null {
    try {
        const url = new URL(value.trim());
        if (url.protocol !== "https:" || url.hostname !== "drive.google.com" || url.username || url.password || url.port) return null;
        const id = url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1]
            ?? (["/open", "/uc"].includes(url.pathname) ? url.searchParams.get("id") : null);
        if (!id || !/^[\w-]{10,200}$/.test(id)) return null;
        return `https://drive.google.com/file/d/${id}/view`;
    } catch { return null; }
}

export const libraryBookInput = z.object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).optional(),
    url: z.string().max(2048).transform((value, ctx) => {
        const normalized = normalizeLibraryUrl(value);
        if (!normalized) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: "أدخل رابط ملف صحيح من Google Drive" }); return z.NEVER; }
        return normalized;
    }),
});

export const messageInput = z.object({ body: z.string().trim().min(1).max(4000) });
export const conversationInput = messageInput.extend({ courseId: z.string().min(1).max(100), studentId: z.string().min(1).max(100).optional() });
export const isAdministration = (role: string) => role === "ADMIN" || role === "SUPERVISOR";
export const isStudent = (role: string) => role === "USER" || role === "STUDENT";
