import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, sessionFromCookie } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** The stored receipt file of one expense, shown inline in the browser. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    if (!(await sessionFromCookie(request.cookies.get(SESSION_COOKIE)?.value))) {
        return new NextResponse("Unauthorized", { status: 401 });
    }

    const { id } = await params;
    const receipt = await prisma.expenseReceipt.findUnique({ where: { expenseId: id } });
    if (!receipt) return new NextResponse("Not found", { status: 404 });

    const download = request.nextUrl.searchParams.get("download") === "1";
    return new NextResponse(Buffer.from(receipt.data), {
        headers: {
            "Content-Type": receipt.mimeType,
            "Content-Length": String(receipt.size),
            "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${receipt.fileName.replace(/"/g, "")}"`,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    });
}
