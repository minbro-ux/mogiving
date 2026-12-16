import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/adminAuth";
import { applyFreeFee, cancelFreeFee, shareIdFromText } from "@/lib/shareStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const back = (req: NextRequest, notice: string) => NextResponse.redirect(new URL(`/admin?${new URLSearchParams({ notice })}`, req.url), 303);

/** POST /api/admin/free-fee (form: link, action=apply|cancel) — 운영자 전용: 인스타 DM으로 인증한 선물의 수수료를 무료로 바꾸거나 되돌린다 */
export async function POST(req: NextRequest) {
  if (!isAdmin()) return NextResponse.redirect(new URL("/admin", req.url), 303);
  const form = await req.formData().catch(() => null);
  const link = form?.get("link");
  const id = typeof link === "string" ? shareIdFromText(link) : null;
  if (!id) return back(req, "free_fee_bad_link");
  try {
    return back(req, `free_fee_${form?.get("action") === "cancel" ? await cancelFreeFee(id) : await applyFreeFee(id)}`);
  } catch (e) {
    console.error("[api/admin/free-fee] 수수료 변경 실패", { shareId: id, error: e instanceof Error ? e.message : String(e) });
    return back(req, "free_fee_error");
  }
}
