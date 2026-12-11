"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isAdministration } from "@/lib/community-validation";
import { toast } from "sonner";

type Conversation = { id: string; course: { id: string; title: string }; student: { id: string; fullName: string }; messages: { body: string }[] };
type Message = { id: string; body: string; createdAt: string; sender: { id: string; fullName: string; role: string } };
type Option = { id: string; title: string };
async function request(url: string, options?: RequestInit) {
    const response = await fetch(url, { cache: "no-store", ...options });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "تعذر إتمام الطلب");
    return result;
}
const roleName = (role: string) => isAdministration(role) ? "الإدارة" : role === "TEACHER" ? "المدرس" : "الطالب";

export function Communication({ initialCourseId = "" }: { initialCourseId?: string }) {
    const { data: session } = useSession();
    const role = session?.user?.role ?? "";
    const staff = isAdministration(role) || role === "TEACHER";
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [courses, setCourses] = useState<Option[]>([]);
    const [students, setStudents] = useState<{ id: string; fullName: string }[]>([]);
    const [courseId, setCourseId] = useState(initialCourseId);
    const [studentId, setStudentId] = useState("");
    const [selected, setSelected] = useState<Conversation | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [cursor, setCursor] = useState<string | null>(null);
    const [draft, setDraft] = useState("");
    const [busy, setBusy] = useState(false);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const sending = useRef(false);
    const selection = useRef<string | null>(null);
    const loadInbox = useCallback(async () => {
        const list = await request(`/api/conversations${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`);
        setConversations(list);
        return list as Conversation[];
    }, [courseId]);
    useEffect(() => {
        let cancelled = false;
        setLoading(true); setError("");
        Promise.all([request(`/api/conversations${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`), request("/api/conversations/options")])
            .then(([list, options]) => { if (!cancelled) { setConversations(list); setCourses(options.courses); } })
            .catch(error => { if (!cancelled) setError(error.message); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [courseId]);
    useEffect(() => {
        let cancelled = false;
        setStudents([]); setStudentId("");
        if (staff && courseId) request(`/api/conversations/options?courseId=${encodeURIComponent(courseId)}`).then(result => { if (!cancelled) setStudents(result.students); }).catch(error => { if (!cancelled) setError(error.message); });
        return () => { cancelled = true; };
    }, [courseId, staff]);
    const loadMessages = useCallback(async (id: string, before?: string) => {
        const result = await request(`/api/conversations/${id}/messages${before ? `?before=${encodeURIComponent(before)}` : ""}`);
        if (selection.current !== id) return;
        setMessages(previous => before ? [...result.messages, ...previous] : result.messages);
        setCursor(result.nextCursor);
    }, []);
    useEffect(() => {
        const timer = window.setInterval(() => {
            if (!document.hidden) void loadInbox().catch(error => setError(error.message));
        }, 10000);
        return () => window.clearInterval(timer);
    }, [loadInbox]);
    useEffect(() => {
        if (!selected) return;
        const id = selected.id;
        // Poll for replies; do not discard loaded history while the user reads older messages.
        const timer = window.setInterval(async () => {
            if (document.hidden) return;
            try {
                const result = await request(`/api/conversations/${id}/messages`);
                if (selection.current !== id) return;
                setMessages(previous => { const merged = new Map(previous.map(message => [message.id, message])); for (const message of result.messages) merged.set(message.id, message); return [...merged.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)); });
            } catch (error) { if (selection.current === id) setError(error instanceof Error ? error.message : "تعذر تحديث الرسائل"); }
        }, 10000);
        return () => window.clearInterval(timer);
    }, [selected]);
    async function choose(conversation: Conversation) {
        selection.current = conversation.id; setSelected(conversation); setMessages([]); setCursor(null); setDraft(""); setError(""); setLoadingMessages(true);
        try { await loadMessages(conversation.id); }
        catch (error) { if (selection.current === conversation.id) setError(error instanceof Error ? error.message : "تعذر تحميل الرسائل"); }
        finally { if (selection.current === conversation.id) setLoadingMessages(false); }
    }
    async function send() {
        if (sending.current || !draft.trim()) return;
        sending.current = true; setBusy(true); setError("");
        try {
            if (selected) {
                const id = selected.id;
                await request(`/api/conversations/${id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: draft }) });
                setDraft("");
                await loadMessages(id);
                await loadInbox();
            } else {
                const result = await request("/api/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ courseId, ...(staff ? { studentId } : {}), body: draft }) });
                setDraft("");
                const list = await loadInbox();
                const conversation = list.find(item => item.id === result.id);
                if (conversation) await choose(conversation);
                setDraft("");
            }
            toast.success("تم إرسال الرسالة");
        } catch (error) { setError(error instanceof Error ? error.message : "تعذر إرسال الرسالة"); }
        finally { sending.current = false; setBusy(false); }
    }
    const selectClass = "h-10 w-full rounded-md border bg-background px-3 text-sm";
    return <div dir="rtl" className="space-y-4 p-4 md:p-6">
        <h1 className="text-2xl font-bold">التواصل</h1>
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">كل محادثة تضم الطالب ومدرس المادة والإدارة. تستطيع الإدارة الاطلاع على جميع الرسائل والمشاركة فيها، ولا توجد محادثات مخفية عنها.</p>
        {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-red-600"><p>{error}</p><Button variant="outline" onClick={() => window.location.reload()}>إعادة المحاولة</Button></div>}
        <label className="block max-w-md space-y-1"><span>المادة</span><select className={selectClass} value={courseId} disabled={busy} onChange={event => { setCourseId(event.target.value); selection.current = null; setSelected(null); setMessages([]); setDraft(""); }}><option value="">كل المواد</option>{courses.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            <Card><CardHeader><CardTitle>المحادثات</CardTitle><Button variant="outline" disabled={busy} onClick={() => { selection.current = null; setSelected(null); setMessages([]); setDraft(""); }}>محادثة جديدة</Button></CardHeader>
                <CardContent className="max-h-[60vh] space-y-2 overflow-y-auto">{loading ? <p role="status">جارٍ التحميل…</p> : !conversations.length ? <p>لا توجد محادثات بعد.</p> : conversations.map(item => <button disabled={busy} aria-pressed={selected?.id === item.id} className={`w-full space-y-1 rounded-lg border p-3 text-right ${selected?.id === item.id ? "border-primary bg-muted" : "hover:bg-muted/50"}`} key={item.id} onClick={() => choose(item)}><p className="font-medium">{item.student.fullName}</p><p className="text-sm">{item.course.title}</p><p className="truncate text-xs text-muted-foreground">{item.messages[0]?.body}</p></button>)}</CardContent>
            </Card>
            <Card><CardHeader><CardTitle>{selected ? `${selected.student.fullName} — ${selected.course.title}` : "بدء محادثة"}</CardTitle></CardHeader><CardContent className="space-y-4">
                {!selected && <>{!courseId && <p className="text-muted-foreground">اختر المادة لبدء محادثة مع المدرس والإدارة.</p>}{staff && courseId && <label className="block space-y-1"><span>الطالب</span><select className={selectClass} value={studentId} onChange={event => setStudentId(event.target.value)}><option value="">اختر الطالب</option>{students.map(student => <option key={student.id} value={student.id}>{student.fullName}</option>)}</select>{!students.length && <p className="text-sm text-muted-foreground">لا يوجد طلاب مسجلون بهذه المادة.</p>}</label>}</>}
                {selected && <div aria-live="polite" className="max-h-[55vh] space-y-3 overflow-y-auto rounded-lg bg-muted/30 p-3">
                    {cursor && <Button disabled={loadingMessages} variant="outline" onClick={async () => { setLoadingMessages(true); try { await loadMessages(selected.id, cursor); } catch (error) { setError(error instanceof Error ? error.message : "تعذر تحميل الرسائل"); } finally { setLoadingMessages(false); } }}>تحميل رسائل أقدم</Button>}
                    {loadingMessages && <p role="status">جارٍ تحميل الرسائل…</p>}
                    {messages.map(message => <article key={message.id} className={`rounded-lg border p-3 ${message.sender.id === session?.user?.id ? "bg-primary/10" : "bg-background"}`}><p className="text-xs font-semibold">{message.sender.fullName} · {roleName(message.sender.role)}</p><p className="my-2 whitespace-pre-wrap break-words text-sm">{message.body}</p><time className="text-xs text-muted-foreground" dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString("ar-EG")}</time></article>)}
                </div>}
                <form className="space-y-2" onSubmit={event => { event.preventDefault(); void send(); }}><label className="block space-y-1"><span>الرسالة</span><Textarea value={draft} maxLength={4000} disabled={busy} onChange={event => setDraft(event.target.value)} placeholder="اكتب رسالتك…" required /></label><Button type="submit" disabled={busy || loadingMessages || !draft.trim() || (!selected && (!courseId || (staff && !studentId)))}>{busy ? "جارٍ الإرسال…" : "إرسال"}</Button></form>
            </CardContent></Card>
        </div>
    </div>;
}
