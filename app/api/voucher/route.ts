import { NextResponse, type NextRequest } from "next/server";
import { alertVoucherRequested } from "@/lib/opsAlerts";
import { voucherAmount } from "@/lib/fee";
import { fundingAvailability, getFundingSummary, openTopupOrder } from "@/lib/paymentStore";
import { isVoucherType } from "@/lib/policy";
import { SHORT_ID_RE, convertShareVoucher, getShare, verifyShareKey } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

const PHONE_RE = /^[0-9-]{9,20}$/;

/**
 * POST /api/voucher { shareId, key, voucherType, name, phone }
 * 기간 내 미도달 선물의 수령인이 모인 금액(원가 기준)을 모바일 상품권으로 전환 신청한다 (CONVERTED_VOUCHER).
 * 금액은 서버가 적립 금액에서 플랫폼 수수료를 빼고 1,000원 단위로 내려 정한다 (1만 원 단위는 고른 상품권, 1천 원 단위는 GS25).
 * 신청이 저장되면 운영자에게 텔레그램으로 알린다.
 * 차액 송금 입금 코드를 발급받아 처리 대기 중(issued·pending)이면 409 topup_in_progress.
 */
export async function POST(req: NextRequest) {
  let body: { shareId?: unknown; key?: unknown; voucherType?: unknown; name?: unknown; phone?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("bad_json");
  }
  const shareId = typeof body.shareId === "string" ? body.shareId : "";
  const key = typeof body.key === "string" ? body.key : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!SHORT_ID_RE.test(shareId) || !key) return bad("bad_request");
  if (!isVoucherType(body.voucherType)) return bad("bad_voucher_type");
  if (name.length < 1 || name.length > 20 || !PHONE_RE.test(phone)) return bad("bad_contact");

  try {
    if (!(await verifyShareKey(shareId, key))) return bad("forbidden", 403);
    // 차액 입금 코드를 받은 뒤에는 상품권으로 바꿀 수 없다 (입금이 확인되면 실물 받기로 완성된다). 운영자가 /admin에서 그 입금을 취소하면 다시 고를 수 있다
    if (await openTopupOrder(shareId)) return bad("topup_in_progress", 409);
    // 1,000원 단위로 내리면 0원이 되는 적립 금액(1,050원 미만)은 상품권으로 보낼 수 없다
    const funding = await fundingAvailability(shareId);
    if (funding && funding.collected > 0 && voucherAmount(funding.collected, funding.feePercent) <= 0) return bad("voucher_too_small", 409);
    const r = await convertShareVoucher(shareId, { type: body.voucherType, name, phone });
    if (!("request" in r)) return r.result === "not_found" ? bad("share_not_found", 404) : bad("voucher_unavailable", 409);
    const request = r.request;
    if (r.result === "converted") {
      const share = await getShare(shareId);
      await alertVoucherRequested(shareId, share?.p.name ?? "", request, funding?.feePercent);
    }
    const summary = await getFundingSummary(shareId, key);
    return NextResponse.json({ ok: true, voucher: summary?.voucher ?? { requestedAt: request.requestedAt, type: request.type, amount: request.amount } });
  } catch (e) {
    console.error("[api/voucher] 모바일 상품권 전환 신청 실패", { shareId, error: e instanceof Error ? e.message : String(e) });
    return bad("store_unavailable", 503);
  }
}
