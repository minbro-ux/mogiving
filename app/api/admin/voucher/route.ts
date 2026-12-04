import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/adminAuth";
import { SHORT_ID_RE, markVoucherSent } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const back = (req: NextRequest, notice: string) => NextResponse.redirect(new URL(`/admin?${new URLSearchParams({ notice })}`, req.url), 303);

/** POST /api/admin/voucher (form: shareId) — 운영자 전용: 모바일 상품권 '발송 필요' → '발송 완료' */
export async function POST(req: NextRequest) {
  if (!isAdmin()) return NextResponse.redirect(new URL("/admin", req.url), 303);
  const form = await req.formData().catch(() => null);
  const shareId = form?.get("shareId");
  if (typeof shareId !== "string" || !SHORT_ID_RE.test(shareId)) return back(req, "bad_request");
  try {
    const v = await markVoucherSent(shareId);
    return back(req, v ? "voucher_sent" : "voucher_missing");
  } catch (e) {
    console.error("[api/admin/voucher] 발송 완료 처리 실패", { shareId, error: e instanceof Error ? e.message : String(e) });
    return back(req, "store_unavailable");
  }
}
