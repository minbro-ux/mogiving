/**
 * 계좌송금 선물하기 (브라우저)
 * 1) prepareDeposit: 주문 저장 + 고유 입금 코드 발급 (/api/deposits)
 * 2) 계좌번호·금액·입금 코드를 보여주고, 보낸 사람이 은행 앱에서 송금
 * 3) submitDeposit: [송금 완료했어요] → 입금 확인 대기 (/api/deposits/submit) — 운영자가 입금을 확인하면 조각에 반영된다
*/

import { recallMyContributions, rememberMyContribution } from "./contribute";
import type { StoredContribution } from "./contributionStore";
import { MAX_GIFT_AMOUNT } from "./policy";

const ERRORS: Record<string, string> = {
  funding_closed: "이미 다 모였거나 기간이 끝난 선물이에요. 화면을 새로고침해 주세요",
  amount_over_remaining: "그사이 남은 금액이 줄었어요. 화면을 새로고침한 뒤 다시 골라 주세요",
  amount_over_limit: `안전한 이용을 위해 한 번에 최대 ${MAX_GIFT_AMOUNT.toLocaleString("ko-KR")}원까지 보낼 수 있어요`,
  amount_leaves_too_little: "보낸 뒤 100원 미만이 남지 않게 금액을 조금 바꿔 주세요",
  share_not_found: "선물 정보를 찾을 수 없어요",
  invalid_amount: "보낼 금액을 다시 확인해 주세요",
  topup_unavailable: "지금은 차액을 보낼 수 없는 선물이에요. 화면을 새로고침해 주세요",
  forbidden: "이 선물을 만든 기기에서만 진행할 수 있어요",
  bad_nickname: "닉네임은 1~20자로 입력해 주세요",
  bad_message: "메시지는 300자까지 쓸 수 있어요",
  transfer_not_configured: "입금 계좌가 아직 준비되지 않았어요. 고객센터로 문의해 주세요",
  too_many_requests: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요",
  order_canceled: "취소된 송금 요청이에요. 처음부터 다시 시도해 주세요",
};
const DEFAULT_ERROR = "잠시 후 다시 시도해 주세요";

export type DepositTicket = { orderId: string; depositCode: string; amount: number; kind: "gift" | "topup" };
export type DepositPrepareResult = ({ ok: true } & DepositTicket) | { ok: false; message: string };

async function post<T>(url: string, body: unknown): Promise<({ ok: true } & T) | { ok: false; message: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => null)) as ({ ok: true } & T) | { ok: false; error?: string } | null;
    if (res.ok && json?.ok) return json;
    const code = json && !json.ok ? json.error : undefined;
    console.error("[mogiving] 계좌송금 요청 실패", { url, status: res.status, code });
    return { ok: false, message: (code && ERRORS[code]) || DEFAULT_ERROR };
  } catch (e) {
    console.error("[mogiving] 계좌송금 요청 실패 (네트워크)", e);
    return { ok: false, message: "네트워크 연결을 확인하고 다시 시도해 주세요" };
  }
}

/** 친구의 선물하기: 입금 코드 발급 */
export const prepareDeposit = (shareId: string, input: { nickname: string; message: string; amount: number }) =>
  post<DepositTicket>("/api/deposits", { shareId, ...input });

/** 수령인 차액 송금: 남은 금액(서버가 정함)의 입금 코드 발급 */
export const prepareTopupDeposit = (shareId: string, key: string) => post<DepositTicket>("/api/deposits", { shareId, kind: "topup", key });

/** [송금 완료했어요] */
export const submitDeposit = (orderId: string) => post<{ status: string }>("/api/deposits/submit", { orderId });

/* ----------------------- 내가 보낸 송금 (이 브라우저에만 보관) ----------------------- */

export type MyPendingDeposit = { orderId: string; depositCode: string; amount: number; nickname: string; message: string; submittedAt: number };
const pendingKey = (shareId: string) => `mogiving:my-deposits:${shareId}`;

/** 입금 확인 전까지 내 화면에만 '입금 확인 중'으로 보여주기 위해 기억해 둔다 */
export function rememberMyDeposit(shareId: string, d: MyPendingDeposit) {
  try {
    const list = recallMyDeposits(shareId).filter((x) => x.orderId !== d.orderId);
    localStorage.setItem(pendingKey(shareId), JSON.stringify([...list, d].slice(-20)));
  } catch {
    /* 저장 공간이 막힌 환경에서는 생략 */
  }
}

export function recallMyDeposits(shareId: string): MyPendingDeposit[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(pendingKey(shareId)) ?? "[]");
    return Array.isArray(v) ? (v as MyPendingDeposit[]) : [];
  } catch {
    return [];
  }
}

/** 운영자가 입금을 확인한 송금은 기억해 둔 목록에서 빼고 '내가 보낸 엽서'로 옮긴다 */
const MATCH_SLACK_MS = 10 * 60 * 1000;

/**
 * 서버 참여 내역에서 내 송금을 찾는다. 친구 화면에는 다른 사람의 이름이 오지 않으므로
 * 금액(초과분 반환 시 더 작을 수 있음)과 시각(송금 완료 뒤 확인)으로 맞춘다. 남은(아직 확인 전) 목록을 돌려준다
 */
export function settleMyDeposits(shareId: string, contributions: StoredContribution[]): MyPendingDeposit[] {
  const pending = recallMyDeposits(shareId);
  if (!pending.length) return pending;
  const claimed = new Set(recallMyContributions(shareId).map((c) => c.id));
  const left: MyPendingDeposit[] = [];
  for (const d of [...pending].sort((a, b) => a.submittedAt - b.submittedAt)) {
    const hit = contributions.find((c) => !claimed.has(c.id) && c.amount > 0 && c.amount <= d.amount && c.createdAt >= d.submittedAt - MATCH_SLACK_MS);
    if (!hit) {
      left.push(d);
      continue;
    }
    claimed.add(hit.id);
    rememberMyContribution(shareId, { id: hit.id, nickname: d.nickname, message: d.message, amount: hit.amount, createdAt: hit.createdAt });
  }
  try {
    localStorage.setItem(pendingKey(shareId), JSON.stringify(left));
  } catch {
    /* 저장 공간이 막힌 환경에서는 생략 */
  }
  return left;
}
