import { NextResponse, type NextRequest } from "next/server";
import { alertDepositSubmitted } from "@/lib/opsAlerts";
import { getDepositOrder, submitDepositOrder } from "@/lib/paymentStore";
import { getShare } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORDER_ID_RE = /^dp_[a-f0-9]{32}$/;
const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/**
 * POST /api/deposits/submit { orderId }
 * 보낸 사람이 [송금 완료했어요]를 누르면 주문을 입금 확인 대기(pending)로 바꾸고 운영자에게 텔레그램으로 알린다.
 * 주문번호는 발급받은 브라우저만 알고 있다. 여러 번 눌러도 알림은 처음 한 번만 간다.
 * 실제 조각·롤링페이퍼 반영은 운영자가 통장 입금을 확인할 때(/admin) 일어난다.
 */
export async function POST(req: NextRequest) {
  let body: { orderId?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("bad_json");
  }
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  if (!ORDER_ID_RE.test(orderId)) return bad("bad_order_id");

  try {
    const before = await getDepositOrder(orderId);
    if (!before) return bad("order_not_found", 404);
    if (before.status === "canceled") return bad("order_canceled", 409);
    const order = before.status === "issued" ? await submitDepositOrder(orderId) : before;
    if (!order) return bad("order_not_found", 404);

    if (before.status === "issued" && order.status === "pending") {
      const share = await getShare(order.shareId);
      await alertDepositSubmitted({
        shareId: order.shareId,
        depositCode: order.depositCode,
        title: share?.t ?? "",
        productName: share?.p.name ?? "",
        nickname: order.nickname,
        amount: order.amount,
        kind: order.kind,
      });
    }
    return NextResponse.json({ ok: true, status: order.status, depositCode: order.depositCode, amount: order.amount });
  } catch (e) {
    console.error("[api/deposits/submit] 송금 완료 처리 실패", { orderId, error: e instanceof Error ? e.message : String(e), detail: (e as { detail?: unknown }).detail });
    return bad("store_unavailable", 503);
  }
}
