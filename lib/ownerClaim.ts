import { createHmac, timingSafeEqual } from "crypto";

/**
 * 다른 기기에서 받는 사람 화면을 여는 '받는 사람 확인 토큰' (서버 전용).
 *
 * 받는 사람 비밀 key는 선물을 만든 기기에만 있고, DB에는 해시만 있어 원래 key를 다시 내줄 수 없다.
 * 그래서 연락처 확인을 통과하면 이 선물 id에 묶인 서명 토큰(cl1.…)을 발급하고,
 * key를 확인하는 모든 곳(verifyShareKey·참여 내역·배송 접수)이 원래 key와 똑같이 받아 준다.
 * 서명 비밀값은 서버 환경변수에만 있다 (SHARE_CLAIM_SECRET, 없으면 SUPABASE_SERVICE_ROLE_KEY).
 * 비밀값이 없는 환경에서는 토큰을 만들지도 받지도 않는다
 */

export const CLAIM_PREFIX = "cl1.";

const secret = () => process.env.SHARE_CLAIM_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export const claimConfigured = () => secret().length >= 16;

const sign = (shareId: string) => createHmac("sha256", secret()).update(`mogiving-owner-claim:${shareId}`).digest("base64url").slice(0, 32);

/** 이 선물의 받는 사람 확인 토큰. 비밀값이 없으면 null */
export function claimToken(shareId: string): string | null {
  return claimConfigured() ? `${CLAIM_PREFIX}${sign(shareId)}` : null;
}

/** key가 이 선물의 받는 사람 확인 토큰인지 */
export function isClaimToken(shareId: string, key: string | null | undefined): boolean {
  if (!key || !key.startsWith(CLAIM_PREFIX) || !claimConfigured()) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(`${CLAIM_PREFIX}${sign(shareId)}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 휴대폰 번호 비교용: 숫자만 */
export const phoneDigits = (s: string) => s.replace(/\D/g, "");
/** 이름 비교용: 공백 제거·소문자 */
export const nameKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();
