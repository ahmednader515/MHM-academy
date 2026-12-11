import { Communication } from "@/components/communication";

export default async function CommunicationPage({ searchParams }: { searchParams: Promise<{ courseId?: string }> }) {
    const { courseId } = await searchParams;
    return <Communication initialCourseId={courseId} />;
}
