const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { test } = require('node:test');

function loader(mocks) {
    const cache = new Map();
    return function load(file) {
        const filename = path.resolve(file);
        if (cache.has(filename)) return cache.get(filename).exports;
        const module = { exports: {} };
        cache.set(filename, module);
        const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
        const localRequire = name => {
            if (name in mocks) return mocks[name];
            if (name.startsWith('@/')) return load(name.slice(2) + '.ts');
            return require(name);
        };
        vm.runInNewContext(code, { module, exports: module.exports, require: localRequire, Response, Request, URL, Date, SyntaxError, console }, { filename });
        return module.exports;
    };
}
const validation = loader({})('lib/community-validation.ts');
test('library accepts Drive file links and rejects scripts, lookalikes, folders and empty names', () => {
    for (const url of ['https://drive.google.com/file/d/abc123456789/view?usp=sharing', 'https://drive.google.com/open?id=abc123456789', 'https://drive.google.com/uc?id=abc123456789']) {
        assert.equal(validation.normalizeLibraryUrl(url), 'https://drive.google.com/file/d/abc123456789/view');
    }
    for (const url of ['javascript:alert(1)', 'http://drive.google.com/file/d/abc123456789/view', 'https://drive.google.com.evil.test/file/d/abc123456789/view', 'https://evilgoogle.com/file/d/abc123456789/view', 'https://drive.google.com/drive/folders/abc123456789', 'https://user:pass@drive.google.com/file/d/abc123456789/view']) assert.equal(validation.normalizeLibraryUrl(url), null);
    assert.equal(validation.libraryBookInput.safeParse({ title: '  ', url: 'https://drive.google.com/file/d/abc123456789/view' }).success, false);
    for (const body of ['', '   ', 'a'.repeat(4001), null, 1]) assert.equal(validation.messageInput.safeParse({ body }).success, false);
});

test('database integration: library and supervised communication across all roles', { skip: !process.argv.includes('--database') }, async t => {
    require('dotenv').config({ quiet: true });
    const { PrismaClient } = require('@prisma/client');
    const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL });
    const prefix = `community-test-${Date.now()}-`;
    let currentUser = null;
    const load = loader({ '@/lib/community-db': { communityDb: db }, '@/lib/db': { db }, '@/lib/auth': { auth: async () => currentUser ? { user: { id: currentUser.id } } : null } });
    const library = load('app/api/courses/[courseId]/library/route.ts');
    const books = load('app/api/courses/[courseId]/library/[bookId]/route.ts');
    const inbox = load('app/api/conversations/route.ts');
    const messages = load('app/api/conversations/[conversationId]/messages/route.ts');
    const options = load('app/api/conversations/options/route.ts');
    const context = values => ({ params: Promise.resolve(values) });
    const request = (body, query = '') => new Request('http://localhost/api/test' + query, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const actor = async (name, role) => db.user.create({ data: { id: prefix + name, fullName: name, phoneNumber: prefix + name, email: prefix + name + '@example.invalid', role } });
    let course;
    try {
        const teacher = await actor('teacher', 'TEACHER');
        const otherTeacher = await actor('other-teacher', 'TEACHER');
        const student = await actor('student', 'USER');
        const otherStudent = await actor('other-student', 'USER');
        const admin = await actor('admin', 'ADMIN');
        const supervisor = await actor('supervisor', 'SUPERVISOR');
        const parent = await actor('parent', 'PARENT');
        course = await db.course.create({ data: { id: prefix + 'course', title: 'مادة اختبار المكتبة والتواصل', userId: teacher.id, isPublished: true } });
        await db.purchase.create({ data: { courseId: course.id, userId: student.id, status: 'ACTIVE' } });
        const ctx = context({ courseId: course.id });
        const input = { title: 'كتاب تجريبي PDF', description: 'وصف الكتاب', url: 'https://drive.google.com/file/d/abc123456789/view?usp=sharing' };
        let bookId, conversationId;

        await t.test('Library: anonymous, unrelated teacher, unenrolled student and parent cannot read; students cannot add', async () => {
            currentUser = null; assert.equal((await library.GET(request(), ctx)).status, 401);
            for (const user of [otherTeacher, otherStudent, parent]) { currentUser = user; assert.equal((await library.GET(request(), ctx)).status, 403); }
            currentUser = student; assert.equal((await library.POST(request(input), ctx)).status, 403);
        });
        await t.test('Library: teacher adds; student and administration see the same persisted book', async () => {
            currentUser = teacher;
            const response = await library.POST(request(input), ctx); assert.equal(response.status, 201);
            const book = await response.json(); bookId = book.id;
            assert.equal(book.url, 'https://drive.google.com/file/d/abc123456789/view');
            for (const user of [student, teacher, admin, supervisor]) {
                currentUser = user;
                const response = await library.GET(request(), ctx); assert.equal(response.status, 200);
                const data = await response.json(); assert.equal(data.books[0].id, bookId); assert.equal(data.canManage, user.role !== 'USER');
            }
            currentUser = teacher; assert.equal((await library.POST(request({ ...input, url: 'javascript:alert(1)' }), ctx)).status, 400);
        });
        await t.test('Library: administration adds; student cannot delete; scoped deletion prevents cross-course access', async () => {
            currentUser = admin; const added = await library.POST(request({ ...input, title: 'كتاب الإدارة' }), ctx); assert.equal(added.status, 201);
            const adminBook = await added.json();
            currentUser = student; assert.equal((await books.DELETE(request(), context({ courseId: course.id, bookId }))).status, 403);
            currentUser = otherTeacher; assert.equal((await books.DELETE(request(), context({ courseId: course.id, bookId }))).status, 403);
            currentUser = teacher; assert.equal((await books.DELETE(request(), context({ courseId: course.id, bookId: 'missing' }))).status, 404);
            currentUser = admin; assert.equal((await books.DELETE(request(), context({ courseId: course.id, bookId: adminBook.id }))).status, 200);
            currentUser = teacher; assert.equal((await books.DELETE(request(), context({ courseId: course.id, bookId }))).status, 200);
            currentUser = student; assert.equal((await (await library.GET(request(), ctx)).json()).books.length, 0);
        });
        await t.test('Communication: student starts a thread and cannot impersonate another student', async () => {
            currentUser = student;
            const result = await inbox.POST(request({ courseId: course.id, studentId: otherStudent.id, body: 'سؤال للمدرس والإدارة' }));
            assert.equal(result.status, 201); const thread = await result.json(); conversationId = thread.id; assert.equal(thread.studentId, student.id);
            const duplicate = await inbox.POST(request({ courseId: course.id, body: 'رسالة ثانية' })); assert.equal((await duplicate.json()).id, conversationId);
            assert.equal(await db.conversation.count({ where: { courseId: course.id } }), 1);
        });
        await t.test('Communication: teacher replies and administrator sees every message and participates', async () => {
            const ctx = context({ conversationId });
            currentUser = teacher; assert.equal((await messages.POST(request({ body: 'رد المدرس' }), ctx)).status, 201);
            currentUser = admin;
            const data = await (await messages.GET(request(), ctx)).json(); assert.equal(data.messages.length, 3); assert.ok(data.messages.some(message => message.body === 'رد المدرس'));
            assert.equal((await messages.POST(request({ body: 'متابعة الإدارة' }), ctx)).status, 201);
            currentUser = student;
            const studentMessages = await (await messages.GET(request(), ctx)).json(); assert.ok(studentMessages.messages.some(message => message.body === 'متابعة الإدارة'));
            currentUser = supervisor; assert.equal((await messages.GET(request(), ctx)).status, 200);
        });
        await t.test('Communication: other students and teachers cannot read, reply or see the thread in inbox', async () => {
            for (const user of [otherTeacher, otherStudent, parent]) {
                currentUser = user;
                assert.equal((await messages.GET(request(), context({ conversationId }))).status, 403);
                assert.equal((await messages.POST(request({ body: 'تدخل غير مسموح' }), context({ conversationId }))).status, 403);
                const response = await inbox.GET(request());
                if (user.role === 'PARENT') assert.equal(response.status, 403); else assert.equal((await response.json()).length, 0);
            }
            currentUser = otherTeacher; assert.equal((await inbox.POST(request({ courseId: course.id, studentId: student.id, body: 'غير مسموح' }))).status, 403);
            currentUser = teacher; assert.equal((await inbox.POST(request({ courseId: course.id, studentId: otherStudent.id, body: 'غير مشترك' }))).status, 403);
        });
        await t.test('Communication: staff can initiate with enrolled students; options respect course ownership', async () => {
            currentUser = teacher;
            const response = await inbox.POST(request({ courseId: course.id, studentId: student.id, body: 'متابعة من المدرس' })); assert.equal(response.status, 201); assert.equal((await response.json()).id, conversationId);
            const data = await (await options.GET(request(undefined, '?courseId=' + course.id))).json(); assert.equal(data.students.length, 1); assert.equal(data.students[0].id, student.id);
            currentUser = otherTeacher; assert.equal((await options.GET(request(undefined, '?courseId=' + course.id))).status, 403);
            currentUser = student; const studentOptions = await (await options.GET(request())).json(); assert.ok(studentOptions.courses.some(item => item.id === course.id));
        });
        await t.test('Communication: empty/oversized messages rejected; history pagination has no missing or duplicate records', async () => {
            currentUser = teacher;
            for (const body of [' ', 'a'.repeat(4001)]) assert.equal((await messages.POST(request({ body }), context({ conversationId }))).status, 400);
            await db.conversationMessage.createMany({ data: Array.from({ length: 60 }, (_, index) => ({ conversationId, senderId: teacher.id, body: 'History ' + index, createdAt: new Date(1700000000000 + index * 1000) })) });
            const first = await (await messages.GET(request(), context({ conversationId }))).json(); assert.equal(first.messages.length, 50); assert.ok(first.nextCursor);
            const second = await (await messages.GET(request(undefined, '?before=' + first.nextCursor), context({ conversationId }))).json();
            const ids = [...first.messages, ...second.messages].map(message => message.id);
            assert.equal(new Set(ids).size, ids.length); assert.equal(ids.length, await db.conversationMessage.count({ where: { conversationId } })); assert.equal(second.nextCursor, null);
        });
        await t.test('Concurrent sends reuse one conversation and persist every message', async () => {
            currentUser = student;
            const before = await db.conversationMessage.count({ where: { conversationId } });
            const responses = await Promise.all(Array.from({ length: 4 }, (_, index) => inbox.POST(request({ courseId: course.id, body: 'Concurrent ' + index }))));
            for (const response of responses) { assert.equal(response.status, 201); assert.equal((await response.json()).id, conversationId); }
            assert.equal(await db.conversation.count({ where: { courseId: course.id } }), 1);
            assert.equal(await db.conversationMessage.count({ where: { conversationId } }), before + 4);
        });
        await t.test('Suspension and revoked teacher roles take effect immediately', async () => {
            currentUser = student; await db.user.update({ where: { id: student.id }, data: { isSuspended: true } });
            assert.equal((await library.GET(request(), ctx)).status, 403); assert.equal((await messages.GET(request(), context({ conversationId }))).status, 403);
            currentUser = teacher; await db.user.update({ where: { id: teacher.id }, data: { role: 'USER' } });
            assert.equal((await library.POST(request(input), ctx)).status, 403);
        });
        await t.test('Library access follows publication, free access and matching active subscriptions, including open-ended plans', async () => {
            currentUser = otherStudent;
            await db.course.update({ where: { id: course.id }, data: { isFree: true } });
            assert.equal((await library.GET(request(), ctx)).status, 200);
            await db.course.update({ where: { id: course.id }, data: { isPublished: false } });
            assert.equal((await library.GET(request(), ctx)).status, 403);
            await db.course.update({ where: { id: course.id }, data: { isPublished: true, isFree: false, targetCurriculum: prefix, targetGrade: 'test-grade' } });
            const plan = await db.subscriptionPlan.create({ data: { id: prefix + 'plan', curriculum: prefix, grade: 'test-grade', price: 0 } });
            try {
                const subscription = await db.subscription.create({ data: { userId: otherStudent.id, planId: plan.id, status: 'ACTIVE', endDate: new Date(Date.now() + 86400000) } });
                assert.equal((await library.GET(request(), ctx)).status, 200);
                assert.ok((await (await options.GET(request())).json()).courses.some(item => item.id === course.id));
                await db.subscription.update({ where: { id: subscription.id }, data: { endDate: new Date(0) } });
                assert.equal((await library.GET(request(), ctx)).status, 403);
                await db.subscription.update({ where: { id: subscription.id }, data: { endDate: null } });
                assert.equal((await library.GET(request(), ctx)).status, 200);
                await db.subscriptionPlan.update({ where: { id: plan.id }, data: { grade: 'different-grade' } });
                assert.equal((await library.GET(request(), ctx)).status, 403);
            } finally { await db.subscriptionPlan.delete({ where: { id: plan.id } }); }
        });
    } finally {
        if (course) await db.course.deleteMany({ where: { id: course.id } });
        await db.user.deleteMany({ where: { id: { startsWith: prefix } } });
        await db.$disconnect();
    }
});
