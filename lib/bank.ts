/**
 * 계좌송금 입금 계좌 (Vercel 환경변수).
 * NEXT_PUBLIC_ 변수는 빌드할 때 화면 코드에 그대로 들어가므로, 값을 바꾸면 다시 배포해야 반영된다.
 *  - NEXT_PUBLIC_BANK_NAME     은행 이름 (예: 카카오뱅크)
 *  - NEXT_PUBLIC_BANK_ACCOUNT  계좌번호 (예: 3333-01-2345678)
 *  - NEXT_PUBLIC_BANK_HOLDER   예금주 (선택)
 */
export const BANK = {
  name: process.env.NEXT_PUBLIC_BANK_NAME?.trim() ?? "",
  account: process.env.NEXT_PUBLIC_BANK_ACCOUNT?.trim() ?? "",
  holder: process.env.NEXT_PUBLIC_BANK_HOLDER?.trim() ?? "",
};

export const bankConfigured = () => !!(BANK.name && BANK.account);

/** 복사할 계좌번호: 은행 앱 붙여넣기에 맞게 숫자만 (하이픈 제거) */
export const accountDigits = () => BANK.account.replace(/[^0-9]/g, "");
