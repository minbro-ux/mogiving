/**
 * 선착순 수수료 무료 (2026-12-17 시작, 인스타 DM 인증 방식)
 * 링크는 모두 기본 수수료로 만들어지고, 만든 사람이 인스타 DM으로 링크를 보내면 운영자가 /admin에서 그 선물만 무료로 바꾼다.
 * 무료 선물은 payload.x.f = 0으로 남고, 이 수를 넘겨 적용할 수 없다 (lib/shareStore applyFreeFee).
 * 행사를 끝내려면 0으로 바꾼다 (이미 무료로 바꾼 선물은 그대로 무료)
 */
export const FREE_FEE_SLOTS = 5;

/** DM을 받을 모기빙 인스타 아이디 (@ 없이). 비어 있으면 아이디와 DM 버튼 없이 안내 문구만 보여준다 */
export const INSTAGRAM_ID: string = "mogiving.gift";

/** 남은 무료 자리. 확인하지 못하면 0 (행사 안내를 숨긴다) */
export async function fetchFreeFeeSlots(): Promise<number> {
  try {
    const res = await fetch("/api/promo", { cache: "no-store" });
    const v = (await res.json()) as { remaining?: unknown };
    return res.ok && typeof v.remaining === "number" ? Math.max(0, v.remaining) : 0;
  } catch {
    return 0;
  }
}
