import { NextResponse, type NextRequest } from "next/server";
import { FREE_FEE_COOKIE } from "@/lib/feePromo";
import { freeFeeSlotsLeft } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/promo → { remaining } : 선착순 수수료 무료 남은 자리. 이미 혜택을 받은 기기에는 0 */
export async function GET(req: NextRequest) {
  const remaining = req.cookies.has(FREE_FEE_COOKIE) ? 0 : await freeFeeSlotsLeft();
  return NextResponse.json({ remaining }, { headers: { "Cache-Control": "no-store" } });
}
