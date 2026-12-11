"use client";

import { useEffect, useState } from "react";
import { CourseLibrary } from "@/components/course-library";

export default function LibraryPage() {
    const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
    const [courseId, setCourseId] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        let cancelled = false;
        fetch("/api/conversations/options", { cache: "no-store" }).then(async response => {
            const result = await response.json();
            if (!response.ok) throw new Error(result.error);
            if (!cancelled) { setCourses(result.courses); setCourseId(result.courses[0]?.id ?? ""); }
        }).catch(error => { if (!cancelled) setError(error.message); }).finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, []);
    return <div dir="rtl" className="space-y-5 p-4 md:p-6">
        <h1 className="text-2xl font-bold">المكتبة</h1>
        {error ? <p role="alert" className="text-red-600">{error}</p> : loading ? <p role="status">جارٍ تحميل المواد…</p> : <>
            <label className="block max-w-md space-y-1"><span>المادة / الصف</span><select className="h-10 w-full rounded-md border bg-background px-3" value={courseId} onChange={event => setCourseId(event.target.value)}>{courses.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
            {courseId ? <CourseLibrary key={courseId} courseId={courseId} /> : <p className="text-muted-foreground">لا توجد مواد متاحة حالياً.</p>}
        </>}
    </div>;
}
