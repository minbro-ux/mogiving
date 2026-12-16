import { NextResponse, type NextRequest } from "next/server";
import { isSharePayload, isShippingAddress } from "@/lib/share";
import { FREE_FEE_COOKIE } from "@/lib/feePromo";
import { alertGiftCreated } from "@/lib/opsAlerts";
import { saveShare } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 원본 구매 링크(최대 4KB)가 잘리거나 거절되지 않도록 여유를 둔다
const MAX_BODY = 16 * 1024;

/** POST /api/share { payload, shipping?, prev? } → { id, key, feePercent, goal, created } : 공동 선물 공유용 짧은 링크 발급·갱신. 새로 만들면 운영자에게 알린다 */
export async function POST(req: NextRequest) {
  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "too large" }, { status: 413 });
  let body: { payload?: unknown; shipping?: unknown; prev?: { id?: unknown; key?: unknown } };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (!isSharePayload(body.payload)) return NextResponse.json({ error: "bad payload" }, { status: 400 });
  if (body.shipping !== undefined && !isShippingAddress(body.shipping)) return NextResponse.json({ error: "bad shipping" }, { status: 400 });
  const prev = typeof body.prev?.id === "string" && typeof body.prev?.key === "string" ? { id: body.prev.id, key: body.prev.key } : undefined;
  try {
    const saved = await saveShare(body.payload, prev, body.shipping, !req.cookies.has(FREE_FEE_COOKIE));
    // 알림 실패는 위시리스트 생성 결과에 영향을 주지 않는다 (alertGiftCreated도 예외를 던지지 않지만 한 번 더 막는다)
    if (saved.created) await alertGiftCreated(saved.id).catch((e) => console.error("[api/share] 생성 알림 실패", { error: e instanceof Error ? e.message : String(e) }));
    // 배송지는 되돌려주지 않는다
    const res = NextResponse.json({ id: saved.id, key: saved.key, feePercent: saved.feePercent, goal: saved.goal, created: !!saved.created });
    if (saved.created && saved.feePercent === 0)
      res.cookies.set(FREE_FEE_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api", maxAge: 365 * 24 * 60 * 60 });
    return res;
  } catch {
    // 저장소 장애 시 클라이언트는 긴 링크(/f/eyJ…)로 대체해 공유한다
    return NextResponse.json({ error: "store unavailable" }, { status: 503 });
  }
}
