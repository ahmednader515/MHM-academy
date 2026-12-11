import { communityDb as db } from "@/lib/community-db";
import { communityUser, accessibleConversation, communityError } from "@/lib/community-access";
import { messageInput } from "@/lib/community-validation";

type Context = { params: Promise<{ conversationId: string }> };
export async function GET(req: Request, { params }: Context) {
    try {
        const user = await communityUser();
        const { conversationId } = await params;
        const conversation = await accessibleConversation(user, conversationId);
        const before = new URL(req.url).searchParams.get("before");
        const messages = await db.conversationMessage.findMany({
            where: { conversationId },
            ...(before ? { cursor: { id: before }, skip: 1 } : {}),
            take: 50, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            include: { sender: { select: { id: true, fullName: true, role: true } } },
        });
        return Response.json({ messages: messages.reverse(), nextCursor: messages.length === 50 ? messages[0]?.id : null, courseTitle: conversation.course.title });
    } catch (error) { return communityError(error); }
}

export async function POST(req: Request, { params }: Context) {
    try {
        const user = await communityUser();
        const { conversationId } = await params;
        await accessibleConversation(user, conversationId);
        const parsed = messageInput.safeParse(await req.json());
        if (!parsed.success) return Response.json({ error: "أدخل رسالة من 1 إلى 4000 حرف" }, { status: 400 });
        // Nested creation updates the inbox timestamp and stores the message atomically.
        await db.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date(), messages: { create: { senderId: user.id, body: parsed.data.body } } } });
        return Response.json({ success: true }, { status: 201 });
    } catch (error) { return communityError(error); }
}
