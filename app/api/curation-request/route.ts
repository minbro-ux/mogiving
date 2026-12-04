import { NextResponse, type NextRequest } from "next/server";
import { parseCurationRequest } from "@/lib/curationRequest";
import { clientIp, createRateLimiter } from "@/lib/rateLimit";
import { curationRequestMessage, sendTelegramAlert } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 요청 남용 방지 (IP당 10분 5건) */
const limited = createRateLimiter({ windowMs: 10 * 60_000, max: 5 });

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/**
 * POST /api/curation-request { url, contact? }
 * 메인 하단 [찾는 선물이 없나요? 큐레이션 요청하기]. DB에 남기지 않고 운영자 텔레그램으로 바로 보낸다.
 * 운영자는 확인 후 data/curatedItems.ts에 상품을 올리고, 연락처가 있으면 등록 완료를 알려 준다
 */
export async function POST(req: NextRequest) {
  if (limited(clientIp(req.headers))) return bad("too_many_requests", 429);

  let body: { url?: unknown; contact?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("bad_json");
  }
  const parsed = parseCurationRequest(body ?? {});
  if (!parsed.ok) return bad(parsed.error);

  const sent = await sendTelegramAlert(curationRequestMessage(parsed.value));
  if (!sent) {
    console.error("[api/curation-request] 요청 알림 발송 실패");
    return bad("request_unavailable", 503);
  }
  return NextResponse.json({ ok: true });
}
