import { CourseLibrary } from "@/components/course-library";

export default async function LibraryPage({ params }: { params: Promise<{ courseId: string }> }) {
    const { courseId } = await params;
    return <div className="p-4 md:p-6"><CourseLibrary courseId={courseId} /></div>;
}
