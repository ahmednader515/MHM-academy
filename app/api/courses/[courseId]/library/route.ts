import { communityDb as db } from "@/lib/community-db";
import { communityUser, communityCourse, communityError } from "@/lib/community-access";
import { libraryBookInput } from "@/lib/community-validation";

type Context = { params: Promise<{ courseId: string }> };

export async function GET(_req: Request, { params }: Context) {
    try {
        const user = await communityUser();
        const { courseId } = await params;
        const { course, canManage } = await communityCourse(user, courseId);
        const books = await db.libraryBook.findMany({ where: { courseId }, orderBy: { createdAt: "desc" }, include: { creator: { select: { fullName: true } } } });
        return Response.json({ books, canManage, courseTitle: course.title });
    } catch (error) { return communityError(error); }
}

export async function POST(req: Request, { params }: Context) {
    try {
        const user = await communityUser();
        const { courseId } = await params;
        await communityCourse(user, courseId, true);
        const parsed = libraryBookInput.safeParse(await req.json());
        if (!parsed.success) return Response.json({ error: "أدخل اسم الكتاب ورابط ملف Google Drive صحيح" }, { status: 400 });
        const book = await db.libraryBook.create({ data: { ...parsed.data, courseId, createdBy: user.id } });
        return Response.json(book, { status: 201 });
    } catch (error) { return communityError(error); }
}
