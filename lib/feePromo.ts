/**
 * 선착순 수수료 무료 (2026-12-17 시작)
 * 시작 이후 공동 선물 링크를 만든 순서대로 이 수만큼 플랫폼 수수료를 받지 않는다.
 * 자리는 서버(lib/shareStore saveShare)가 링크를 저장할 때 정하고 payload.x.f = 0으로 남긴다. 이전에 만든 선물은 해당하지 않는다.
 * 행사를 끝내려면 0으로 바꾼다 (이미 무료로 만든 선물은 그대로 무료)
 */
export const FREE_FEE_SLOTS = 5;

/** 무료 혜택을 받은 기기 표시. 한 사람이 여러 자리를 가져가지 않게 한다 (로그인이 없어 기기 단위) */
export const FREE_FEE_COOKIE = "mogiving_free_fee";

/** 이 화면에서 마지막으로 안내한 남은 자리. 링크를 만드는 사이 마감됐는지 알려줄 때 쓴다 */
let lastShown = 0;
export const shownFreeFeeSlots = () => lastShown;

/** 남은 무료 자리 (이 기기가 이미 받았거나 확인하지 못하면 0 → 평소 수수료로 안내) */
export async function fetchFreeFeeSlots(): Promise<number> {
  try {
    const res = await fetch("/api/promo", { cache: "no-store" });
    const v = (await res.json()) as { remaining?: unknown };
    lastShown = res.ok && typeof v.remaining === "number" ? Math.max(0, v.remaining) : 0;
  } catch {
    lastShown = 0;
  }
  return lastShown;
}
