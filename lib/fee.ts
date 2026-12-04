/** 플랫폼 수수료. 화면과 서버가 같은 계산을 쓰도록 여기에만 둔다 */
export const FEE_PERCENT = 5;

/**
 * 선물 원가(base_price) → 최종 목표 금액(goal): 수수료 5%를 더해 100원 단위로 올림.
 * 금액 계산에 소수(1.05)를 쓰지 않도록 정수로 곱한 뒤 나눈다
 */
export const goalWithFee = (basePrice: number) => (basePrice > 0 ? Math.ceil((basePrice * (100 + FEE_PERCENT)) / 10_000) * 100 : 0);

/** 화면에 보여줄 수수료. 올림분을 포함해 '선물 금액 + 수수료 = 목표 금액'이 항상 맞게 한다 */
export const feeAmount = (basePrice: number) => goalWithFee(basePrice) - Math.max(0, basePrice);

/** 모바일 상품권은 1,000원 단위로만 보낸다 (그 미만은 절사) */
export const VOUCHER_UNIT = 1_000;

/**
 * 모바일 상품권 전환 금액: 적립 금액에서 플랫폼 수수료 비율을 뺀 원가 상당액을 1,000원 단위로 내림.
 * = floor((collected × 100 / 105) / 1000) × 1000 — 예) 30,000원 → 28,000원, 80,000원 → 76,000원.
 * 목표 금액 = 원가 × (100 + 수수료%) / 100 이므로 그 역산이다.
 * DB 함수 mogiving_convert_voucher(20261205000000 마이그레이션)와 서버 전환 신청(shareStore)이 같은 계산을 쓴다
 */
export const voucherAmount = (collected: number) =>
  collected > 0 ? Math.floor(Math.floor((collected * 100) / (100 + FEE_PERCENT)) / VOUCHER_UNIT) * VOUCHER_UNIT : 0;
