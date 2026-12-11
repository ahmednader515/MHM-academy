"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, ExternalLink, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

type Book = { id: string; title: string; description: string | null; url: string; creator: { fullName: string } };
export function CourseLibrary({ courseId }: { courseId: string }) {
    const [data, setData] = useState<{ books: Book[]; canManage: boolean; courseTitle: string } | null>(null);
    const [error, setError] = useState("");
    const [title, setTitle] = useState("");
    const [url, setUrl] = useState("");
    const [description, setDescription] = useState("");
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const endpoint = `/api/courses/${courseId}/library`;
    const load = useCallback(async () => {
        try {
            const response = await fetch(endpoint, { cache: "no-store" });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            setData(result); setError("");
        } catch (error) { setError(error instanceof Error ? error.message : "تعذر تحميل المكتبة"); }
    }, [endpoint]);
    useEffect(() => { setData(null); void load(); }, [load]);
    async function mutate(bookId?: string) {
        if (pending.current) return;
        if (bookId && !window.confirm("حذف الكتاب من مكتبة المادة؟")) return;
        pending.current = true; setBusy(true);
        try {
            const response = await fetch(bookId ? `${endpoint}/${bookId}` : endpoint, {
                method: bookId ? "DELETE" : "POST", headers: { "Content-Type": "application/json" },
                ...(!bookId ? { body: JSON.stringify({ title, url, description }) } : {}),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            if (!bookId) { setTitle(""); setUrl(""); setDescription(""); }
            toast.success(bookId ? "تم حذف الكتاب" : "تمت إضافة الكتاب");
            await load();
        } catch (error) { toast.error(error instanceof Error ? error.message : "تعذر حفظ التغيير"); }
        finally { pending.current = false; setBusy(false); }
    }
    return <Card dir="rtl">
        <CardHeader><CardTitle className="flex items-center gap-2"><BookOpen className="h-5 w-5" />مكتبة المادة</CardTitle>{data && <p className="text-sm text-muted-foreground">{data.courseTitle}</p>}</CardHeader>
        <CardContent className="space-y-5">
            {error ? <div role="alert"><p className="text-red-600">{error}</p><Button variant="outline" onClick={load}>إعادة المحاولة</Button></div> : !data ? <p role="status">جارٍ تحميل المكتبة…</p> : <>
                {data.canManage && <form className="space-y-3 rounded-lg border p-4" onSubmit={event => { event.preventDefault(); void mutate(); }}>
                    <h3 className="font-semibold">إضافة كتاب PDF من Google Drive</h3>
                    <label className="block space-y-1"><span>اسم الكتاب</span><Input required maxLength={200} value={title} onChange={event => setTitle(event.target.value)} /></label>
                    <label className="block space-y-1"><span>رابط ملف Google Drive</span><Input required type="url" dir="ltr" placeholder="https://drive.google.com/file/d/…/view" value={url} onChange={event => setUrl(event.target.value)} /></label>
                    <label className="block space-y-1"><span>وصف الكتاب (اختياري)</span><Textarea maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} /></label>
                    <p className="text-sm text-muted-foreground">ارفع كتاب PDF على Google Drive، ثم اجعل المشاركة «أي شخص لديه الرابط» بصلاحية العرض، وانسخ رابط الملف هنا.</p>
                    <Button disabled={busy || !title.trim() || !url.trim()} type="submit">{busy ? "جارٍ الحفظ…" : "إضافة الكتاب"}</Button>
                </form>}
                {!data.books.length && <p className="text-muted-foreground">لم تتم إضافة كتب لهذه المادة بعد.</p>}
                <div className="grid gap-3 sm:grid-cols-2">{data.books.map(book => <article key={book.id} className="min-w-0 space-y-3 rounded-lg border p-4">
                    <h3 className="break-words font-semibold">{book.title}</h3>
                    {book.description && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{book.description}</p>}
                    <p className="text-xs text-muted-foreground">أضافه: {book.creator.fullName}</p>
                    <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><a href={book.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />فتح الكتاب</a></Button>
                        {data.canManage && <Button disabled={busy} variant="destructive" onClick={() => mutate(book.id)} aria-label={`حذف ${book.title}`}><Trash2 className="h-4 w-4" /></Button>}</div>
                </article>)}</div>
            </>}
        </CardContent>
    </Card>;
}
