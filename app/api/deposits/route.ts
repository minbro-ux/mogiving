import { NextResponse, type NextRequest } from "next/server";
import { bankConfigured } from "@/lib/bank";
import { TOPUP_NICKNAME } from "@/lib/contributionStore";
import { createDepositOrder, fundingAvailability } from "@/lib/paymentStore";
import { MAX_GIFT_AMOUNT, MIN_LAST_AMOUNT, amountProblem } from "@/lib/policy";
import { clientIp, createRateLimiter } from "@/lib/rateLimit";
import { SHORT_ID_RE, verifyShareKey } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 입금 코드를 마구 발급해 코드 공간을 채우는 남용 방지 (IP당 1분 20건) */
const limited = createRateLimiter({ windowMs: 60_000, max: 20 });

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/**
 * POST /api/deposits → { orderId, depositCode, amount, kind }
 * 선물하기 2단계(계좌송금 안내)를 열 때 주문을 저장하고 고유 입금 코드를 발급한다 (status: issued).
 * 금액은 여기 저장한 값으로만 확인하므로 화면에서 금액을 바꿔도 반영되지 않는다.
 *  - 친구의 선물하기: { shareId, nickname, message, amount } — 1회 최대 MAX_GIFT_AMOUNT(5만 원)
 *  - 수령인 차액 송금: { shareId, kind: "topup", key } — 기간이 끝난 미완성 선물의 남은 금액 (금액은 서버가 정한다)
 */
export async function POST(req: NextRequest) {
  if (!bankConfigured()) return bad("transfer_not_configured", 503);
  if (limited(clientIp(req.headers))) return bad("too_many_requests", 429);

  let body: { shareId?: unknown; nickname?: unknown; message?: unknown; amount?: unknown; kind?: unknown; key?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("bad_json");
  }
  const shareId = typeof body.shareId === "string" ? body.shareId : "";
  if (!SHORT_ID_RE.test(shareId)) return bad("bad_share_id");

  try {
    if (body.kind === "topup") {
      const key = typeof body.key === "string" ? body.key : "";
      if (!key || !(await verifyShareKey(shareId, key))) return bad("forbidden", 403);
      const funding = await fundingAvailability(shareId);
      if (!funding) return bad("share_not_found", 404);
      if (!funding.pendingChoice || funding.remaining < MIN_LAST_AMOUNT) return bad("topup_unavailable", 409);
      const order = await createDepositOrder({ shareId, kind: "topup", nickname: TOPUP_NICKNAME, message: "", amount: funding.remaining }, funding.recipientName);
      return NextResponse.json({ ok: true, orderId: order.orderId, depositCode: order.depositCode, amount: order.amount, kind: order.kind });
    }

    const nickname = typeof body.nickname === "string" ? body.nickname.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const amount = typeof body.amount === "number" && Number.isInteger(body.amount) ? body.amount : NaN;
    if (nickname.length < 1 || nickname.length > 20) return bad("bad_nickname");
    if (message.length > 300) return bad("bad_message");
    if (!Number.isFinite(amount) || amount < MIN_LAST_AMOUNT) return bad("invalid_amount");
    if (amount > MAX_GIFT_AMOUNT) return bad("amount_over_limit");

    const funding = await fundingAvailability(shareId);
    if (!funding) return bad("share_not_found", 404);
    if (!funding.open) return bad("funding_closed", 409);
    if (amount > funding.remaining) return bad("amount_over_remaining", 409);
    const problem = amountProblem(amount, funding.remaining);
    if (problem) return bad(problem === "too_small" ? "invalid_amount" : problem === "too_large" ? "amount_over_limit" : "amount_leaves_too_little");

    const order = await createDepositOrder({ shareId, kind: "gift", nickname, message, amount }, funding.recipientName);
    return NextResponse.json({ ok: true, orderId: order.orderId, depositCode: order.depositCode, amount: order.amount, kind: order.kind });
  } catch (e) {
    console.error("[api/deposits] 입금 코드 발급 실패", { shareId, error: e instanceof Error ? e.message : String(e), detail: (e as { detail?: unknown }).detail });
    return bad("store_unavailable", 503);
  }
}
