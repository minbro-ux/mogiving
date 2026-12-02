import { NextResponse, type NextRequest } from "next/server";
import { isReportReason } from "@/lib/policy";
import { clientIp, createRateLimiter } from "@/lib/rateLimit";
import { SHORT_ID_RE } from "@/lib/shareStore";
import { giftReportedMessage, sendTelegramAlert } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 신고 남용 방지 (IP당 10분 5건) */
const limited = createRateLimiter({ windowMs: 10 * 60_000, max: 5 });

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/**
 * POST /api/report { shareId, reason, detail? }
 * 위시리스트 상세 하단 [부적절한 선물 신고하기]. 운영자에게 텔레그램으로 바로 알린다.
 * 운영자는 확인 후 약관 제11조의2에 따라 선물을 중단하고 원송금자에게 돌려준다.
 */
export async function POST(req: NextRequest) {
  if (limited(clientIp(req.headers))) return bad("too_many_requests", 429);

  let body: { shareId?: unknown; reason?: unknown; detail?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("bad_json");
  }
  const shareId = typeof body.shareId === "string" ? body.shareId : "";
  if (!SHORT_ID_RE.test(shareId)) return bad("bad_share_id");
  if (!isReportReason(body.reason)) return bad("bad_reason");
  const detail = typeof body.detail === "string" ? body.detail.trim() : "";
  if (detail.length > 300) return bad("bad_detail");

  const sent = await sendTelegramAlert(giftReportedMessage({ shareId, reason: body.reason, detail }));
  if (!sent) {
    console.error("[api/report] 신고 알림 발송 실패", { shareId, reason: body.reason });
    return bad("report_unavailable", 503);
  }
  return NextResponse.json({ ok: true });
}
