import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { piecesAmount, pieceInfo } from "../lib/pieces";
import { MAX_GIFT_AMOUNT, amountProblem, isReportReason } from "../lib/policy";

describe("1회 최대 선물 금액 (청소년 보호)", () => {
  it("50,000원까지는 보낼 수 있다", () => {
    assert.equal(MAX_GIFT_AMOUNT, 50_000);
    assert.equal(amountProblem(50_000, 1_000_000), null);
    assert.equal(amountProblem(1_000, 1_000_000), null);
  });

  it("50,000원을 넘으면 too_large", () => {
    assert.equal(amountProblem(50_001, 1_000_000), "too_large");
    assert.equal(amountProblem(100_000, 1_000_000), "too_large");
  });

  it("남은 금액 전부라도 50,000원을 넘으면 막는다", () => {
    assert.equal(amountProblem(60_000, 60_000), "too_large");
    assert.equal(amountProblem(40_000, 40_000), null);
  });

  it("기존 최소 금액 규칙은 그대로다", () => {
    assert.equal(amountProblem(500, 10_000), "too_small");
    assert.equal(amountProblem(500, 500), null);
    assert.equal(amountProblem(9_950, 10_000), "leaves_too_little");
  });

  it("조각 단위가 한도보다 크면 1조각도 한도를 넘는다 (화면은 금액 직접 입력으로 전환)", () => {
    const p = pieceInfo(10_500_000, 0);
    assert.ok(p.unit > MAX_GIFT_AMOUNT);
    assert.equal(amountProblem(piecesAmount(1, p.unit, 10_500_000), 10_500_000), "too_large");
  });
});

describe("신고 사유", () => {
  it("정해진 사유만 받는다", () => {
    assert.ok(isReportReason("선물을 강요하거나 압박해요"));
    assert.ok(!isReportReason("아무 말"));
    assert.ok(!isReportReason(undefined));
  });
});
