import { NextResponse, type NextRequest } from "next/server";
import { alertOwnerClaimed } from "@/lib/opsAlerts";
import { claimToken } from "@/lib/ownerClaim";
import { clientIp, createRateLimiter } from "@/lib/rateLimit";
import { SHORT_ID_RE, checkOwnerContact, getShare, verifyShareKey } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 연락처·수령 코드 대입 방지: IP당 10분 8회, 선물당 10분 8회 */
const byIp = createRateLimiter({ windowMs: 10 * 60_000, max: 8 });
const byShare = createRateLimiter({ windowMs: 10 * 60_000, max: 8 });

const bad = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

/**
 * POST /api/share/claim — 선물을 만든 기기가 아니어도 받는 사람 화면을 연다.
 *  - { shareId, code }: 받는 사람 화면에 보이는 수령 코드(= 받는 사람 비밀 key) → 그대로 돌려준다
 *  - { shareId, name, phone }: 선물을 만들 때 입력한 배송지의 받는 분 이름·휴대폰 번호 → 받는 사람 확인 토큰(cl1.…)
 *    선물 기간이 끝난 뒤에만 (친구가 연락처를 알고 기간 중 메시지·금액을 엿보는 것을 막는다). 열리면 운영자에게 알린다
 * 응답 { ok, key } — 클라이언트는 이 key를 이 기기에 저장해 받는 사람 화면으로 바꾼다
 */
export async function POST(req: NextRequest) {
  let body: { shareId?: unknown; code?: unknown; name?: unknown; phone?: unknown };
  try {
    body = await req.json();
  } catch {
    return bad("bad_json");
  }
  const shareId = typeof body.shareId === "string" ? body.shareId : "";
  if (!SHORT_ID_RE.test(shareId)) return bad("bad_share_id");
  if (byIp(clientIp(req.headers)) || byShare(shareId)) return bad("too_many_requests", 429);

  try {
    const share = await getShare(shareId);
    if (!share) return bad("share_not_found", 404);

    if (typeof body.code === "string" && body.code.trim()) {
      const code = body.code.trim();
      if (!(await verifyShareKey(shareId, code))) return bad("wrong_code", 403);
      return NextResponse.json({ ok: true, key: code, via: "code" });
    }

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!name || name.length > 20 || !/^[0-9-\s]{9,20}$/.test(phone)) return bad("bad_contact");
    if (share.d > Date.now()) return bad("not_closed", 409);
    const token = claimToken(shareId);
    if (!token) return bad("claim_unavailable", 503);
    const r = await checkOwnerContact(shareId, name, phone);
    if (r === "not_found") return bad("share_not_found", 404);
    if (r === "no_contact") return bad("no_contact", 409);
    if (r === "mismatch") return bad("wrong_contact", 403);
    await alertOwnerClaimed(shareId, share.p.name);
    return NextResponse.json({ ok: true, key: token, via: "contact" });
  } catch (e) {
    console.error("[api/share/claim] 받는 사람 확인 실패", { shareId, error: e instanceof Error ? e.message : String(e) });
    return bad("store_unavailable", 503);
  }
}
