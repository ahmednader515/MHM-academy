import { communityDb as db } from "@/lib/community-db";
import { communityUser, communityCourse, communityError, CommunityError } from "@/lib/community-access";
import { isAdministration, isStudent } from "@/lib/community-validation";
import { courseMatchesSubscription } from "@/lib/subscription-utils";

export async function GET(req: Request) {
    try {
        const user = await communityUser();
        const staff = isAdministration(user.role) || user.role === "TEACHER";
        if (!staff && !isStudent(user.role)) throw new CommunityError("غير مسموح بالوصول", 403);
        const courseId = new URL(req.url).searchParams.get("courseId");
        if (courseId && staff) {
            const { course } = await communityCourse(user, courseId, true);
            // Only disclose students already associated with this course or its subscription plan.
            const students = await db.user.findMany({
                where: { role: { in: ["USER", "STUDENT"] }, isSuspended: false, OR: [
                    { purchases: { some: { courseId, status: "ACTIVE" } } },
                    { conversations: { some: { courseId } } },
                    { subscriptions: { some: { status: "ACTIVE", OR: [{ endDate: null }, { endDate: { gt: new Date() } }], plan: { curriculum: course.targetCurriculum ?? "__none__", grade: course.targetGrade ?? "__none__", OR: [{ level: null }, { level: course.targetLevel }] } } } },
                ] },
                select: { id: true, fullName: true }, orderBy: { fullName: "asc" },
            });
            return Response.json({ students });
        }
        const courses = await db.course.findMany({ where: staff ? (isAdministration(user.role) ? {} : { userId: user.id }) : { isPublished: true }, include: { purchases: { where: { userId: user.id, status: "ACTIVE" }, select: { id: true } } }, orderBy: { title: "asc" } });
        const subscriptions = staff ? [] : await db.subscription.findMany({ where: { userId: user.id, status: "ACTIVE", OR: [{ endDate: null }, { endDate: { gt: new Date() } }] }, include: { plan: true } });
        return Response.json({ courses: courses.filter(course => staff || course.isFree || course.purchases.length || subscriptions.some(subscription => courseMatchesSubscription(course, subscription))).map(({ id, title }) => ({ id, title })) });
    } catch (error) { return communityError(error); }
}
