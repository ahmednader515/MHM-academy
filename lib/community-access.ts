import { auth } from "@/lib/auth";
import { communityDb as db } from "@/lib/community-db";
import { courseMatchesSubscription } from "@/lib/subscription-utils";
import { isAdministration, isStudent } from "@/lib/community-validation";
import type { Course } from "@prisma/client";

export class CommunityError extends Error {
    constructor(message: string, public status: number) { super(message); }
}

export async function communityUser() {
    const session = await auth();
    if (!session?.user?.id) throw new CommunityError("سجّل الدخول أولاً", 401);
    // Read current permissions so revoked roles and suspended accounts cannot keep access.
    const user = await db.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, isSuspended: true } });
    if (!user || user.isSuspended) throw new CommunityError("غير مسموح بالوصول", 403);
    return user;
}

export async function studentHasCourse(studentId: string, course: Course) {
    if (!course.isPublished) return false;
    if (course.isFree) return true;
    const purchase = await db.purchase.findUnique({ where: { userId_courseId: { userId: studentId, courseId: course.id } } });
    if (purchase?.status === "ACTIVE") return true;
    const subscriptions = await db.subscription.findMany({ where: { userId: studentId, status: "ACTIVE", OR: [{ endDate: null }, { endDate: { gt: new Date() } }] }, include: { plan: true } });
    return subscriptions.some(subscription => courseMatchesSubscription(course, subscription));
}

export async function communityCourse(user: { id: string; role: string }, courseId: string, write = false) {
    const course = await db.course.findUnique({ where: { id: courseId } });
    if (!course) throw new CommunityError("المادة غير موجودة", 404);
    const canManage = isAdministration(user.role) || (user.role === "TEACHER" && course.userId === user.id);
    if (!canManage && (write || !isStudent(user.role) || !(await studentHasCourse(user.id, course)))) {
        throw new CommunityError("غير مسموح بالوصول لهذه المادة", 403);
    }
    return { course, canManage };
}

export async function accessibleConversation(user: { id: string; role: string }, id: string) {
    const conversation = await db.conversation.findUnique({ where: { id }, include: { course: true } });
    if (!conversation) throw new CommunityError("المحادثة غير موجودة", 404);
    const allowed = isAdministration(user.role)
        || (user.role === "TEACHER" && conversation.course.userId === user.id)
        || (isStudent(user.role) && conversation.studentId === user.id);
    if (!allowed) throw new CommunityError("غير مسموح بعرض هذه المحادثة", 403);
    return conversation;
}

export function communityError(error: unknown) {
    if (error instanceof CommunityError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return Response.json({ error: "بيانات غير صحيحة" }, { status: 400 });
    console.error("[COMMUNITY]", error);
    return Response.json({ error: "تعذر إتمام الطلب، حاول مرة أخرى" }, { status: 500 });
}
