import { communityDb as db } from "@/lib/community-db";
import { communityUser, communityCourse, communityError, CommunityError, studentHasCourse } from "@/lib/community-access";
import { conversationInput, isAdministration, isStudent } from "@/lib/community-validation";
import { Prisma } from "@prisma/client";

export async function GET(req: Request) {
    try {
        const user = await communityUser();
        if (!isAdministration(user.role) && user.role !== "TEACHER" && !isStudent(user.role)) throw new CommunityError("غير مسموح بالوصول", 403);
        const courseId = new URL(req.url).searchParams.get("courseId");
        const conversations = await db.conversation.findMany({
            where: { ...(courseId ? { courseId } : {}), ...(isAdministration(user.role) ? {} : user.role === "TEACHER" ? { course: { userId: user.id } } : { studentId: user.id }) },
            include: { course: { select: { id: true, title: true } }, student: { select: { id: true, fullName: true } }, messages: { take: 1, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { body: true, createdAt: true } } },
            orderBy: { updatedAt: "desc" },
        });
        return Response.json(conversations);
    } catch (error) { return communityError(error); }
}

export async function POST(req: Request) {
    try {
        const user = await communityUser();
        const parsed = conversationInput.safeParse(await req.json());
        if (!parsed.success) return Response.json({ error: "أدخل رسالة من 1 إلى 4000 حرف وحدد المادة" }, { status: 400 });
        const { courseId, body } = parsed.data;
        const { course } = await communityCourse(user, courseId);
        const studentId = isStudent(user.role) ? user.id : parsed.data.studentId;
        if (!studentId) throw new CommunityError("اختر الطالب", 400);
        if (!isStudent(user.role)) {
            const student = await db.user.findUnique({ where: { id: studentId }, select: { role: true, isSuspended: true } });
            if (!student || !isStudent(student.role) || student.isSuspended || !(await studentHasCourse(studentId, course))) throw new CommunityError("الطالب غير مشترك في هذه المادة", 403);
        }
        const where = { courseId_studentId: { courseId, studentId } };
        const update = { updatedAt: new Date(), messages: { create: { senderId: user.id, body } } };
        let conversation;
        try {
            conversation = await db.conversation.upsert({
                where,
                create: { courseId, studentId, messages: { create: { senderId: user.id, body } } },
                update,
            });
        } catch (error) {
            // Concurrent first messages can race when Prisma uses a nested upsert.
            if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
            conversation = await db.conversation.update({ where, data: update });
        }
        return Response.json(conversation, { status: 201 });
    } catch (error) { return communityError(error); }
}
