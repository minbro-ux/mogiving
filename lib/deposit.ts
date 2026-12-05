/**
 * 계좌송금 선물하기 (브라우저)
 * 1) prepareDeposit: 주문 저장 + 고유 입금 코드 발급 (/api/deposits)
 * 2) 계좌번호·금액·입금 코드를 보여주고, 보낸 사람이 은행 앱에서 송금
 * 3) submitDeposit: [송금 완료했어요] → 입금 확인 대기 (/api/deposits/submit) — 운영자가 입금을 확인하면 조각에 반영된다
*/

import { rememberMyContribution } from "./contribute";
import type { MyDepositResult } from "./contributionStore";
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

/* ----------------------- 돌려받을 초과 입금 (이 브라우저에만 보관) ----------------------- */

/**
 * 입금 확인 시점에 선물이 먼저 다 채워져 반영하지 못한 금액. 운영자가 보낸 계좌로 돌려준다.
 * sent: 보낸 금액, refund: 돌려줄 금액 (sent와 같으면 전액), done: 운영자가 반환 완료로 표시함
 */
export type MyRefund = { orderId: string; depositCode: string; sent: number; refund: number; done: boolean };
const refundKey = (shareId: string) => `mogiving:my-refunds:${shareId}`;

export function recallMyRefunds(shareId: string): MyRefund[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(refundKey(shareId)) ?? "[]");
    return Array.isArray(v) ? (v as MyRefund[]).filter((r) => r && typeof r.orderId === "string" && r.refund > 0) : [];
  } catch {
    return [];
  }
}

function saveMyRefunds(shareId: string, list: MyRefund[]) {
  try {
    localStorage.setItem(refundKey(shareId), JSON.stringify(list.slice(-20)));
  } catch {
    /* 저장 공간이 막힌 환경에서는 생략 */
  }
}

/** 서버에 처리 결과를 물어볼 내 주문 번호: 입금 확인 전인 것 + 아직 반환 완료 전인 초과 입금 */
export const myPendingOrderIds = (shareId: string) => [
  ...recallMyDeposits(shareId).map((d) => d.orderId),
  ...recallMyRefunds(shareId)
    .filter((r) => !r.done)
    .map((r) => r.orderId),
];

export type MyDepositState = { pending: MyPendingDeposit[]; refunds: MyRefund[] };

/**
 * 운영자가 입금을 확인한 송금은 기억해 둔 목록에서 빼고 '내가 보낸 엽서'로 옮긴다.
 * 다른 친구의 금액은 서버가 가리므로, 내 주문 번호로 받은 처리 결과(mine)로만 맞춘다.
 * 선물이 먼저 채워져 일부(또는 전액)를 반영하지 못했으면 돌려받을 금액으로 기억해 안내한다.
 * mine이 없으면(조회 실패 등) 아무것도 바꾸지 않는다
 */
export function settleMyDeposits(shareId: string, mine: MyDepositResult[] | undefined): MyDepositState {
  const pending = recallMyDeposits(shareId);
  const refunds = recallMyRefunds(shareId);
  if (!mine || (!pending.length && !refunds.length)) return { pending, refunds };
  const byId = new Map(mine.map((r) => [r.orderId, r]));
  const left: MyPendingDeposit[] = [];
  const nextRefunds = refunds.map((f) => (byId.get(f.orderId)?.refundStatus === "done" ? { ...f, done: true } : f));
  for (const d of pending) {
    const r = byId.get(d.orderId);
    if (!r || r.status === "issued" || r.status === "pending") {
      left.push(d);
      continue;
    }
    // 취소된 주문은 목록에서만 뺀다
    if (r.status !== "confirmed") continue;
    if (r.contributionId && r.recordedAmount > 0)
      rememberMyContribution(shareId, { id: r.contributionId, nickname: d.nickname, message: d.message, amount: r.recordedAmount, createdAt: r.confirmedAt ?? Date.now() });
    const refund = r.refundAmount ?? 0;
    if (refund > 0 && !nextRefunds.some((f) => f.orderId === d.orderId))
      nextRefunds.push({ orderId: d.orderId, depositCode: d.depositCode, sent: r.recordedAmount + refund, refund, done: r.refundStatus === "done" });
  }
  try {
    localStorage.setItem(pendingKey(shareId), JSON.stringify(left));
  } catch {
    /* 저장 공간이 막힌 환경에서는 생략 */
  }
  saveMyRefunds(shareId, nextRefunds);
  return { pending: left, refunds: nextRefunds };
}
