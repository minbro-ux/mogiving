import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/adminAuth";
import { alertGiftCompleted } from "@/lib/opsAlerts";
import { PaymentStoreError, cancelDepositOrder, confirmDepositOrder, markRefundDone } from "@/lib/paymentStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORDER_ID_RE = /^[A-Za-z0-9_=-]{6,64}$/;

const back = (req: NextRequest, query: Record<string, string>) => NextResponse.redirect(new URL(`/admin?${new URLSearchParams(query)}#deposits`, req.url), 303);

/**
 * POST /api/admin/deposits (form: action, orderId) — 운영자 전용 (관리자 세션 쿠키, SameSite=strict)
 *  - confirm: 통장 입금 확인 → 조각·달성률에 합산 (mogiving_confirm_deposit). 처음 100% 완성되면 발주 알림
 *  - cancel:  입금되지 않은 주문 취소
 *  - refunded: 초과 입금을 돌려준 뒤 반환 완료 표시
 */
export async function POST(req: NextRequest) {
  if (!isAdmin()) return NextResponse.redirect(new URL("/admin", req.url), 303);
  const form = await req.formData().catch(() => null);
  const action = form?.get("action");
  const orderId = form?.get("orderId");
  if (typeof orderId !== "string" || !ORDER_ID_RE.test(orderId)) return back(req, { notice: "bad_request" });

  try {
    if (action === "confirm") {
      const r = await confirmDepositOrder(orderId);
      if (r.completedNow) await alertGiftCompleted(r.shareId, r.kind === "topup" ? r.recordedAmount : undefined);
      const notice = r.already ? "already" : r.refundAmount > 0 ? "confirmed_refund" : "confirmed";
      return back(req, { notice, amount: String(r.refundAmount) });
    }
    if (action === "cancel") {
      await cancelDepositOrder(orderId);
      return back(req, { notice: "canceled" });
    }
    if (action === "refunded") {
      await markRefundDone(orderId);
      return back(req, { notice: "refunded" });
    }
    return back(req, { notice: "bad_request" });
  } catch (e) {
    const code = e instanceof PaymentStoreError ? e.code : "store_unavailable";
    console.error("[api/admin/deposits] 처리 실패", { orderId, action, code, error: e instanceof Error ? e.message : String(e), detail: (e as { detail?: unknown }).detail });
    return back(req, { notice: code });
  }
}
