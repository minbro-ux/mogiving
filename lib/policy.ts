/** 공동 선물 운영 규칙. 화면 문구와 서버 판단이 같은 값을 쓰도록 여기에만 둔다 */

/**
 * 이용자 안내용 핵심 고지. 선물하기 화면·푸터·약관에 같은 문장을 쓴다
 */
export const DEPOSIT_NOTICE = "선물은 안내된 모기빙 계좌로 송금하며, 받는 분 통장 표시에 입금 코드를 넣어야 합니다. 운영자가 입금을 확인한 뒤 조각과 롤링페이퍼에 반영됩니다.";
export const UNDER_GOAL_NOTICE =
  "선물 총액이 모두 채워지면 실물 상품이 발송되며, 선물 기간이 끝날 때까지 다 채워지지 않으면 ① 받는 사람이 남은 차액을 보내 실물 상품을 받거나 ② 모인 금액에서 수수료를 뺀 금액만큼 모바일 상품권으로 전환해 받을 수 있습니다.";

/** 환불 요약 고지 (푸터·선물하기 안내). 상세 조항은 REFUND_CLAUSES */
export const REFUND_NOTICE =
  "보낸 사람은 선물이 사용(실물 발주 또는 모바일 상품권 전환)되기 전까지 송금일로부터 7일 이내에 전액 환불을 요청할 수 있고, 사용된 이후에는 환불이 제한됩니다. 선물 총액을 넘어 반영되지 못한 송금은 전액 돌려드립니다.";

/** 선물 완성 후 수령인이 실물 선물을 고르지 않으면 모바일 상품권으로 전환하는 기한(일) */
export const UNCHOSEN_CONVERT_DAYS = 30;

/** 환불 핵심 조항. 이용약관 제10조와 환불 정책에 같은 문장을 쓴다 */
export const REFUND_CLAUSES = [
  "보낸 사람의 송금은 운영자가 입금을 확인한 때 지정 선물의 조각으로 반영됩니다. 입금이 확인되지 않은 송금 요청은 반영되지 않습니다.",
  "보낸 사람은 반영된 선물이 사용(실물 선물 발주 또는 모바일 상품권 전환)되기 전까지 송금일로부터 7일 이내에 전액 환불을 요청할 수 있습니다.",
  "받는 사람이 선물을 사용하여 실물 선물 발주가 시작되었거나 모바일 상품권이 발급 완료된 이후에는 환불이 제한됩니다.",
  `선물 완성 후 ${UNCHOSEN_CONVERT_DAYS}일 이내에 받는 사람이 실물 선물을 선택하지 않거나 남는 금액이 생긴 경우, 그 금액(수수료 제외)에 상응하는 모바일 상품권(기프티콘)으로 전환·지급되며 미사용을 사유로 한 임의 취소는 발생하지 않습니다.`,
  "선물 총액이 이미 채워졌거나 수령 방식이 정해진 뒤 확인된 송금, 잘못 보낸 송금은 보낸 계좌로 전액 돌려드립니다.",
] as const;

/** 수령인이 고를 수 있는 모바일 상품권 종류 */
export const VOUCHER_TYPES = ["신세계 모바일상품권", "컬쳐랜드 문화상품권", "스타벅스 e카드", "배달의민족 상품권"] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];
export const isVoucherType = (v: unknown): v is VoucherType => typeof v === "string" && (VOUCHER_TYPES as readonly string[]).includes(v);

/** 모바일 상품권 전환 신청 후 입력한 연락처로 발송하기까지의 기한 (영업일). 운영자가 직접 발송하므로 이 약속을 지킬 수 있게 정한다 */
export const VOUCHER_SEND_BUSINESS_DAYS = 1;

/** 공동 선물을 만들 때 고를 수 있는 선물 기간(일) */
export const FUNDING_PERIOD_DAYS = [3, 7, 14];

/** 저장할 수 있는 마감일의 상한. 기기 시계 오차로 정상 개설이 줄어들지 않게 하루 여유를 둔다 */
export const maxDeadline = (now = Date.now()) => now + (Math.max(...FUNDING_PERIOD_DAYS) + 1) * 24 * 60 * 60 * 1000;

/** 선물 보태기 최소 금액 */
export const MIN_AMOUNT = 1000;
/** 마지막 남은 금액을 채울 때의 최소 금액 */
export const MIN_LAST_AMOUNT = 100;
/** 친구 한 명이 한 번에 보낼 수 있는 최대 금액 (청소년 과도 지출 방지). 수령인 차액 송금에는 적용하지 않는다 */
export const MAX_GIFT_AMOUNT = 50_000;

/** 청소년 이용 안내. 위시리스트 만들기·선물하기 화면의 필수 확인과 약관에 같은 문장을 쓴다 */
export const AGE_NOTICE = "만 14세 이상만 이용 가능하며, 미성년자는 본인 용돈 범위 내에서 이용합니다.";

/** [부적절한 선물 신고하기] 사유. 약관 제11조의2와 신고 API가 같은 목록을 쓴다 */
export const REPORT_REASONS = ["선물을 강요하거나 압박해요", "만 14세 미만이 만든 것 같아요", "허위·사기 상품이 의심돼요", "불쾌한 메시지·사진이 있어요", "기타"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const isReportReason = (v: unknown): v is ReportReason => typeof v === "string" && (REPORT_REASONS as readonly string[]).includes(v);

/**
 * 이 금액으로 참여할 수 있는지. 문제가 없으면 null.
 * 남은 금액이 1,000원 미만이어도 그 금액 그대로 결제해 100%를 채울 수 있어야 하고,
 * 보낸 뒤 100원 미만이 남으면 선물을 완성하기 어려우므로 막는다
 */
export function amountProblem(amount: number, remaining: number): "too_small" | "too_large" | "leaves_too_little" | null {
  if (amount > MAX_GIFT_AMOUNT) return "too_large";
  if (amount < MIN_AMOUNT && !(amount === remaining && amount >= MIN_LAST_AMOUNT)) return "too_small";
  const rest = remaining - amount;
  return rest > 0 && rest < MIN_LAST_AMOUNT ? "leaves_too_little" : null;
}
