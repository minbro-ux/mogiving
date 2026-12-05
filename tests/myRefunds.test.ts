import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { myPendingOrderIds, recallMyRefunds, rememberMyDeposit, settleMyDeposits } from "../lib/deposit";
import { recallMyContributions } from "../lib/contribute";

// 브라우저 localStorage 대체 (deposit·contribute는 호출할 때만 읽으므로 import 뒤에 넣어도 된다)
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};

const SHARE = "AbCdEfG";
const base = { status: "confirmed" as const, confirmedAt: 1, refundStatus: "none" as const, refundAmount: 0 };
const remember = (orderId: string, amount: number) =>
  rememberMyDeposit(SHARE, { orderId, depositCode: `코드${orderId}`, amount, nickname: "나", message: "", submittedAt: 0 });

beforeEach(() => mem.clear());

test("일부 초과: 반영된 금액은 엽서로, 남은 금액은 반환 안내로", () => {
  remember("o1", 1100);
  const s = settleMyDeposits(SHARE, [{ ...base, orderId: "o1", contributionId: "c1", recordedAmount: 1000, refundAmount: 100, refundStatus: "required" }]);
  assert.deepEqual(s.pending, []);
  assert.deepEqual(s.refunds, [{ orderId: "o1", depositCode: "코드o1", sent: 1100, refund: 100, done: false }]);
  assert.equal(recallMyContributions(SHARE)[0]?.amount, 1000);
  // 반환 완료 전까지는 계속 서버에 물어본다
  assert.deepEqual(myPendingOrderIds(SHARE), ["o1"]);
});

test("전액 초과: 엽서 없이 반환 안내만, 반환 완료되면 done으로 바뀌고 더 묻지 않는다", () => {
  remember("o2", 1000);
  const first = settleMyDeposits(SHARE, [{ ...base, orderId: "o2", contributionId: null, recordedAmount: 0, refundAmount: 1000, refundStatus: "required" }]);
  assert.deepEqual(first.refunds, [{ orderId: "o2", depositCode: "코드o2", sent: 1000, refund: 1000, done: false }]);
  assert.equal(recallMyContributions(SHARE).length, 0);

  const second = settleMyDeposits(SHARE, [{ ...base, orderId: "o2", contributionId: null, recordedAmount: 0, refundAmount: 1000, refundStatus: "done" }]);
  assert.equal(second.refunds[0]?.done, true);
  assert.equal(recallMyRefunds(SHARE).length, 1);
  assert.deepEqual(myPendingOrderIds(SHARE), []);
});

test("정상 반영과 취소는 반환 안내를 만들지 않는다", () => {
  remember("o3", 1000);
  remember("o4", 2000);
  remember("o5", 3000);
  const s = settleMyDeposits(SHARE, [
    { ...base, orderId: "o3", contributionId: "c3", recordedAmount: 1000 },
    { ...base, orderId: "o4", status: "canceled", contributionId: null, recordedAmount: 0, confirmedAt: null },
    { ...base, orderId: "o5", status: "pending", contributionId: null, recordedAmount: 0, confirmedAt: null },
  ]);
  assert.deepEqual(s.refunds, []);
  assert.deepEqual(s.pending.map((d) => d.orderId), ["o5"]);
});

test("조회 실패(mine 없음)면 아무것도 바꾸지 않는다", () => {
  remember("o6", 1000);
  const s = settleMyDeposits(SHARE, undefined);
  assert.equal(s.pending.length, 1);
  assert.deepEqual(s.refunds, []);
});
