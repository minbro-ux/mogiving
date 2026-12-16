import { NextResponse } from "next/server";
import { freeFeeSlotsLeft } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/promo → { remaining } : 선착순 수수료 무료(인스타 DM 인증) 남은 자리 */
export async function GET() {
  return NextResponse.json({ remaining: await freeFeeSlotsLeft() }, { headers: { "Cache-Control": "no-store" } });
}
