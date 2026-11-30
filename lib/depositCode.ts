/**
 * 계좌송금 '받는 분 통장 표시'용 고유 입금 코드.
 * 규칙: [받는 사람 이름 앞 2~3글자] + [숫자 3자리] — 예) 예진402, 김예진517, Sam208
 * 은행·토스·카카오뱅크 앱의 받는 분 표시 칸에서 잘리지 않도록 항상 6자 이내로 만든다.
 * 확인 대기 중인 다른 주문과 겹치지 않는지는 저장소(DB 고유 인덱스)가 확인하고, 겹치면 숫자를 바꿔 다시 만든다.
 */

export const DEPOSIT_CODE_MAX = 6;
const DIGITS = 3;
const FALLBACK_PREFIX = "모기";

/** 이름에서 한글·영문·숫자만 남겨 앞 2~3글자 (이름이 한 글자면 그대로, 비어 있으면 '모기') */
export function depositPrefix(name: string) {
  const chars = Array.from(name.normalize("NFC").replace(/[^가-힣a-zA-Z0-9]/g, ""));
  if (chars.length === 0) return FALLBACK_PREFIX;
  return chars.slice(0, DEPOSIT_CODE_MAX - DIGITS).join("");
}

/** random: 0 이상 1 미만 (테스트에서 고정값을 넣는다) */
export function makeDepositCode(name: string, random: () => number = Math.random) {
  const n = 100 + Math.floor(random() * 900); // 100~999
  return `${depositPrefix(name)}${n}`;
}

export const isDepositCode = (v: unknown): v is string =>
  typeof v === "string" && Array.from(v).length >= 2 && Array.from(v).length <= DEPOSIT_CODE_MAX && /^[가-힣a-zA-Z0-9]+$/.test(v);
