/**
 * 모바일 상품권 지급 내역 나누기 (화면·/admin·텔레그램 공용).
 * 1만 원 단위는 받는 사람이 고른 상품권으로, 1천 원 단위 잔액은 GS25 모바일 상품권(1,000·3,000·5,000원권 조합)으로 보낸다.
 * 전환 금액은 이미 1,000원 단위로 내림돼 있다 (lib/fee voucherAmount)
 */

export const GS25_VOUCHER = "GS25 모바일 상품권";
/** GS25 모바일 상품권 권종 (큰 것부터) */
export const GS25_DENOMINATIONS = [5_000, 3_000, 1_000] as const;

export type VoucherSplit = {
  /** 고른 상품권으로 보낼 금액 (1만 원 단위) */
  main: number;
  /** GS25로 보낼 금액 (1천 원 단위, 0~9,000원) */
  gs25: number;
  /** GS25 권종 조합 (장 수가 가장 적게) */
  gs25Pieces: { value: number; count: number }[];
};

export function splitVoucher(amount: number): VoucherSplit {
  const total = Math.max(0, Math.floor(amount / 1_000) * 1_000);
  const main = Math.floor(total / 10_000) * 10_000;
  const gs25 = total - main;
  let left = gs25;
  const gs25Pieces: VoucherSplit["gs25Pieces"] = [];
  for (const value of GS25_DENOMINATIONS) {
    const count = Math.floor(left / value);
    if (count > 0) gs25Pieces.push({ value, count });
    left -= count * value;
  }
  return { main, gs25, gs25Pieces };
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
/** 70000 → "7만 원", 6000 → "6천 원" */
const shortWon = (n: number) => (n >= 10_000 && n % 10_000 === 0 ? `${n / 10_000}만 원` : n % 1_000 === 0 && n < 10_000 ? `${n / 1_000}천 원` : won(n));

/** 받는 사람 화면: "신세계 모바일상품권 70,000원 + GS25 모바일 상품권 6,000원" (잔액이 없으면 고른 상품권만) */
export function voucherSplitText(voucherType: string, amount: number): string {
  const s = splitVoucher(amount);
  const parts = [s.main > 0 && `${voucherType} ${won(s.main)}`, s.gs25 > 0 && `${GS25_VOUCHER} ${won(s.gs25)}`].filter(Boolean);
  return parts.length ? parts.join(" + ") : `${voucherType} ${won(0)}`;
}

/** GS25 권종 조합: "5천 원권 1장 + 1천 원권 1장" */
export function gs25PiecesText(gs25: number): string {
  return splitVoucher(gs25).gs25Pieces.map((p) => `${shortWon(p.value)}권 ${p.count}장`).join(" + ");
}

/** /admin·운영 알림: "[신세계 모바일상품권 7만 원 + GS25 6천 원]" */
export function voucherSplitShort(voucherType: string, amount: number): string {
  const s = splitVoucher(amount);
  const parts = [s.main > 0 && `${voucherType} ${shortWon(s.main)}`, s.gs25 > 0 && `GS25 ${shortWon(s.gs25)}`].filter(Boolean);
  return `[${parts.join(" + ") || `${voucherType} 0원`}]`;
}
