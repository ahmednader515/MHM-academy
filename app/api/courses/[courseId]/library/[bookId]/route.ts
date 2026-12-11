import { communityDb as db } from "@/lib/community-db";
import { communityUser, communityCourse, communityError } from "@/lib/community-access";

export async function DELETE(_req: Request, { params }: { params: Promise<{ courseId: string; bookId: string }> }) {
    try {
        const user = await communityUser();
        const { courseId, bookId } = await params;
        await communityCourse(user, courseId, true);
        const result = await db.libraryBook.deleteMany({ where: { id: bookId, courseId } });
        if (!result.count) return Response.json({ error: "الكتاب غير موجود" }, { status: 404 });
        return Response.json({ success: true });
    } catch (error) { return communityError(error); }
}
