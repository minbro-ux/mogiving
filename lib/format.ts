export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 20000 → "2만 원", 5000 → "5천 원", 15000 → "1.5만 원" */
export function shortWon(n: number) {
  if (n >= 10000 && n % 1000 === 0) return `${(n / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}만 원`;
  if (n >= 1000 && n < 10000 && n % 1000 === 0) return `${n / 1000}천 원`;
  return won(n);
}

export const percent = (raised: number, goal: number) =>
  goal <= 0 ? 0 : Math.floor((raised / goal) * 100);

export function dDay(deadline: number, now = Date.now()) {
  const diff = deadline - now;
  if (diff <= 0) return "마감";
  if (diff < 86_400_000) return "오늘 마감";
  return `D-${Math.ceil(diff / 86_400_000)}`;
}

export function timeAgo(ts: number, now = Date.now()) {
  const m = Math.floor((now - ts) / 60_000);
  if (m < 1) return "방금 전";
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

/*
 * 날짜 표시는 항상 한국 시간(KST, UTC+9, 서머타임 없음)으로 직접 계산한다.
 * 서버(Vercel, UTC)와 브라우저(KST)가 같은 글자를 그려야 하이드레이션 오류가 나지 않는다
 */
const KST_OFFSET_MS = 9 * 3_600_000;
const kstParts = (ts: number) => {
  const d = new Date(ts + KST_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes() };
};
const pad2 = (n: number) => String(n).padStart(2, "0");

/** "12.05." */
export function kstMonthDay(ts: number) {
  const p = kstParts(ts);
  return `${pad2(p.m)}.${pad2(p.d)}.`;
}

/** "2026. 12. 5." */
export function kstDate(ts: number) {
  const p = kstParts(ts);
  return `${p.y}. ${p.m}. ${p.d}.`;
}

/** "12월 5일 오후 03:04" */
export function kstDateTime(ts: number) {
  const p = kstParts(ts);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${p.m}월 ${p.d}일 ${p.h < 12 ? "오전" : "오후"} ${pad2(h12)}:${pad2(p.min)}`;
}
