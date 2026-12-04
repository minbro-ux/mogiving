import { NextResponse, type NextRequest } from "next/server";
import { newCurationRequestId, parseCurationRequest } from "@/lib/curationRequest";
import { clientIp, createRateLimiter } from "@/lib/rateLimit";
import { curationRequestAlert, sendTelegramAlert } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 요청 남용 방지 (IP당 10분 5건) */
const limited = createRateLimiter({ windowMs: 10 * 60_000, max: 5 });

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/**
 * POST /api/curation-request { url, contact? }
 * 메인 하단 [찾는 선물이 없나요? 큐레이션 요청하기]. DB에 남기지 않고 운영자 텔레그램으로 바로 보낸다.
 * 알림에는 요청 ID와 [✅ 승인 및 등록]·[❌ 반려] 버튼이 붙는다. 요청 ID↔URL은 알림 본문 자체가 기록이다
 * (리스너 scripts/telegram-curation-bot.mjs가 버튼의 ID와 본문의 ID가 같은지 확인한 뒤 본문의 URL을 쓴다)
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

  const alert = curationRequestAlert({ id: newCurationRequestId(), ...parsed.value });
  const sent = await sendTelegramAlert(alert.text, { inlineKeyboard: alert.inlineKeyboard });
  if (!sent) {
    console.error("[api/curation-request] 요청 알림 발송 실패");
    return bad("request_unavailable", 503);
  }
  return NextResponse.json({ ok: true });
}
