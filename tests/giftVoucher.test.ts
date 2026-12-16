import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

/**
 * 공동 선물 상태와 계좌송금 — 로컬 파일 저장소로 확인한다 (Supabase 없이).
 * 조각 반영(saveContribution)과 상태 전환, 차액 송금, 모바일 상품권 전환, 입금 코드 발급·확인을 본다
 */
describe("공동 선물 상태와 수령 방식", () => {
  let dir = "";
  let mods: {
    share: typeof import("@/lib/shareStore");
    contrib: typeof import("@/lib/contributionStore");
    payment: typeof import("@/lib/paymentStore");
    fee: typeof import("@/lib/fee");
  };

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "mogiving-gift-"));
    process.env.SHARE_STORE_DIR = dir;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    mods = {
      share: await import("@/lib/shareStore"),
      contrib: await import("@/lib/contributionStore"),
      payment: await import("@/lib/paymentStore"),
      fee: await import("@/lib/fee"),
    };
  });
  after(() => rm(dir, { recursive: true, force: true }));

  const newGift = (price: number) =>
    mods.share.saveShare({
      id: "f1",
      o: "민수",
      t: "생일 공동 선물",
      r: 0,
      d: Date.now() + 3 * 24 * 60 * 60 * 1000,
      p: { id: "p1", brand: "브랜드", name: "선물", price, emoji: "🎁", bg: "#fff", category: "기타", mall: "기타" } as never,
    }, undefined, undefined, false); // 기본 수수료 5% 선물 (선착순 무료는 feePromo.test.ts)

  /** 기간이 끝난 것으로 만든다 (마감일은 API로 바꿀 수 없으므로 파일을 직접 고친다) */
  const expire = async (id: string) => {
    const file = path.join(dir, "shares.json");
    const all = JSON.parse(await readFile(file, "utf8"));
    all[id].payload.d = Date.now() - 1000;
    await writeFile(file, JSON.stringify(all));
  };

  it("새로 만들면 created가 표시되고, 갱신하면 표시되지 않는다", async () => {
    const created = await newGift(10_000);
    assert.equal(created.created, true);
    const again = await mods.share.saveShare(
      { id: "f1", o: "민수", t: "생일 공동 선물", r: 10, d: Date.now() + 1000, p: { id: "p1", brand: "", name: "선물", price: 10_000, emoji: "🎁", bg: "#fff", category: "기타", mall: "기타" } as never },
      created,
    );
    assert.equal(again.created, undefined);
  });

  it("100% 도달 시 COMPLETED_FULL이 되고, completedNow는 완성시킨 결제에서만 true", async () => {
    const { id } = await newGift(10_000);
    const goal = (await mods.payment.fundingAvailability(id))!.goal;
    assert.equal(goal, 10_500);
    const first = await mods.contrib.saveContribution(id, { nickname: "a", message: "", amount: 5_000 });
    assert.equal(first.completedNow, false);
    const last = await mods.contrib.saveContribution(id, { nickname: "b", message: "", amount: 5_500 });
    assert.equal(last.completedNow, true);
    const a = await mods.payment.fundingAvailability(id);
    assert.equal(a?.status, "COMPLETED_FULL");
    assert.equal(a?.open, false);
    await assert.rejects(mods.contrib.saveContribution(id, { nickname: "c", message: "", amount: 1000 }), (e: { code?: string }) => e.code === "funding_closed");
  });

  it("기간이 끝난 미도달 선물은 결제가 취소되지 않고 PENDING_CHOICE가 된다", async () => {
    const { id } = await newGift(10_000);
    await mods.contrib.saveContribution(id, { nickname: "a", message: "", amount: 3_000 });
    await expire(id);
    const a = await mods.payment.fundingAvailability(id);
    assert.equal(a?.status, "PENDING_CHOICE");
    assert.equal(a?.pendingChoice, true);
    assert.equal(a?.collected, 3_000, "적립 금액 유지");
    await assert.rejects(mods.contrib.saveContribution(id, { nickname: "b", message: "", amount: 1000 }), (e: { code?: string }) => e.code === "funding_closed");
  });

  it("차액 결제: 남은 금액과 정확히 같을 때만 반영되고 COMPLETED_FULL이 된다", async () => {
    const { id } = await newGift(10_000);
    await mods.contrib.saveContribution(id, { nickname: "a", message: "", amount: 3_000 });
    await assert.rejects(mods.contrib.saveTopupContribution(id, 7_500), (e: { code?: string }) => e.code === "topup_unavailable", "기간 중에는 불가");
    await expire(id);
    await assert.rejects(mods.contrib.saveTopupContribution(id, 7_000), (e: { code?: string }) => e.code === "topup_unavailable", "금액 불일치");
    const r = await mods.contrib.saveTopupContribution(id, 7_500);
    assert.equal(r.completedNow, true);
    assert.equal(r.contribution.nickname, mods.contrib.TOPUP_NICKNAME);
    const a = await mods.payment.fundingAvailability(id);
    assert.equal(a?.status, "COMPLETED_FULL");
    assert.equal(a?.achieved, true);
    assert.deepEqual(await mods.share.convertShareVoucher(id, { type: "스타벅스 e카드", name: "민수", phone: "010-1234-5678" }), { result: "unavailable" });
  });

  it("모바일 상품권 전환: 기간 종료 후에만, 수수료를 뺀 원가 기준 금액으로 한 번만", async () => {
    const { id, key } = await newGift(10_000);
    await mods.contrib.saveContribution(id, { nickname: "a", message: "", amount: 4_200 });
    const req = { type: "스타벅스 e카드", name: "민수", phone: "010-1234-5678" };
    assert.deepEqual(await mods.share.convertShareVoucher(id, req), { result: "unavailable" }, "기간 중에는 불가");
    await expire(id);

    const r = await mods.share.convertShareVoucher(id, req);
    assert.equal(r.result, "converted");
    assert.ok("request" in r);
    assert.equal(r.request.amount, 4_000, "4,200 × 100 / 105");
    assert.equal(r.request.amount, mods.fee.voucherAmount(4_200));
    assert.equal((await mods.share.convertShareVoucher(id, req)).result, "already");

    const summary = await mods.payment.getFundingSummary(id, key);
    assert.equal(summary?.status, "CONVERTED_VOUCHER");
    assert.equal(summary?.voucher?.amount, 4_000);
    assert.equal(summary?.voucher?.type, "스타벅스 e카드");
    const friendView = await mods.payment.getFundingSummary(id);
    assert.equal(friendView?.voucher?.amount, undefined, "금액·종류는 수령인에게만");

    await assert.rejects(mods.contrib.saveTopupContribution(id, 6_300), (e: { code?: string }) => e.code === "topup_unavailable", "전환 후 차액 결제 불가");
  });

  it("적립 금액이 0원이면 상품권으로 전환할 수 없다", async () => {
    const { id } = await newGift(10_000);
    await expire(id);
    assert.deepEqual(await mods.share.convertShareVoucher(id, { type: "스타벅스 e카드", name: "민수", phone: "010-1234-5678" }), { result: "unavailable" });
  });

  it("계좌송금: 입금 코드 발급 → 송금 완료(pending) → 입금 확인 시에만 조각에 반영", async () => {
    const { id } = await newGift(10_000);
    const order = await mods.payment.createDepositOrder({ shareId: id, kind: "gift", nickname: "지수", message: "생일 축하해! 🎂", amount: 3_000 }, "민수");
    assert.match(order.depositCode, /^민수\d{3}$/);
    assert.equal(order.status, "issued");

    const submitted = await mods.payment.submitDepositOrder(order.orderId);
    assert.equal(submitted?.status, "pending");
    assert.equal((await mods.payment.fundingAvailability(id))?.collected, 0, "입금 확인 전에는 반영되지 않는다");
    const waiting = await mods.payment.listDepositOrders(["issued", "pending"], 50);
    assert.ok(waiting.some((o) => o.orderId === order.orderId && o.depositCode === order.depositCode && o.recipient === "민수"));

    const r = await mods.payment.confirmDepositOrder(order.orderId);
    assert.equal(r.recordedAmount, 3_000);
    assert.equal(r.refundAmount, 0);
    assert.equal(r.already, false);
    assert.equal((await mods.payment.fundingAvailability(id))?.collected, 3_000);
    const again = await mods.payment.confirmDepositOrder(order.orderId);
    assert.equal(again.already, true, "두 번 눌러도 한 번만 반영");
    assert.equal((await mods.payment.fundingAvailability(id))?.collected, 3_000);
  });

  it("계좌송금: 마감 뒤 확인해도 반영되고, 이미 다 채워졌으면 넘친 금액은 반환 대상으로 남는다", async () => {
    const { id } = await newGift(10_000);
    const a = await mods.payment.createDepositOrder({ shareId: id, kind: "gift", nickname: "a", message: "", amount: 8_000 }, "민수");
    const b = await mods.payment.createDepositOrder({ shareId: id, kind: "gift", nickname: "b", message: "", amount: 5_000 }, "민수");
    assert.notEqual(a.depositCode, b.depositCode, "확인 대기 중인 코드는 겹치지 않는다");
    await expire(id);
    const ra = await mods.payment.confirmDepositOrder(a.orderId);
    assert.equal(ra.recordedAmount, 8_000, "마감 전에 보낸 송금은 마감 후 확인해도 반영");
    const rb = await mods.payment.confirmDepositOrder(b.orderId);
    assert.equal(rb.recordedAmount, 2_500, "남은 금액까지만");
    assert.equal(rb.refundAmount, 2_500);
    assert.equal(rb.completedNow, true);
    const refunds = await mods.payment.listRefundAttention(50);
    assert.ok(refunds.some((x) => x.orderId === b.orderId && x.refundAmount === 2_500));
    await mods.payment.markRefundDone(b.orderId);
    assert.ok(!(await mods.payment.listRefundAttention(50)).some((x) => x.orderId === b.orderId));
  });

  it("계좌송금: 취소한 주문은 확인할 수 없다", async () => {
    const { id } = await newGift(10_000);
    const o = await mods.payment.createDepositOrder({ shareId: id, kind: "gift", nickname: "a", message: "", amount: 1_000 }, "민수");
    await mods.payment.cancelDepositOrder(o.orderId);
    await assert.rejects(mods.payment.confirmDepositOrder(o.orderId), (e: { code?: string }) => e.code === "order_closed");
  });
});

describe("입금 코드", () => {
  it("이름 앞 2~3글자 + 숫자 3자리, 항상 6자 이내", async () => {
    const { makeDepositCode, depositPrefix, isDepositCode } = await import("@/lib/depositCode");
    assert.equal(makeDepositCode("예진", () => 0.302), "예진371");
    assert.equal(depositPrefix("김예진"), "김예진");
    assert.equal(depositPrefix("남궁민수"), "남궁민");
    assert.equal(depositPrefix("Samantha"), "Sam");
    assert.equal(depositPrefix("🎂 예 진!"), "예진");
    assert.equal(depositPrefix("!!!"), "모기");
    for (const name of ["예진", "김예진", "남궁민수", "Samantha", "a", "", "😀😀"]) {
      for (const r of [0, 0.5, 0.999999]) {
        const code = makeDepositCode(name, () => r);
        assert.ok(Array.from(code).length <= 6, code);
        assert.ok(isDepositCode(code), code);
        assert.match(code, /\d{3}$/);
      }
    }
  });
});

describe("상태 계산과 금액", () => {
  it("giftStatusOf", async () => {
    const { giftStatusOf } = await import("@/lib/giftStatus");
    const now = 1_000_000;
    assert.equal(giftStatusOf({ collected: 0, goal: 100, deadline: now + 1, now }), "ACTIVE");
    assert.equal(giftStatusOf({ collected: 100, goal: 100, deadline: now + 1, now }), "COMPLETED_FULL");
    assert.equal(giftStatusOf({ collected: 50, goal: 100, deadline: now, now }), "PENDING_CHOICE");
    assert.equal(giftStatusOf({ stored: "ACTIVE", collected: 50, goal: 100, deadline: now - 1, now }), "PENDING_CHOICE", "크론이 늦어도 마감일로 판단");
    assert.equal(giftStatusOf({ stored: "CONVERTED_VOUCHER", collected: 50, goal: 100, deadline: now - 1, now }), "CONVERTED_VOUCHER");
  });

  it("voucherAmount: 수수료를 뺀 원가 상당액을 1,000원 단위로 내림", async () => {
    const { goalWithFee, voucherAmount } = await import("@/lib/fee");
    assert.equal(voucherAmount(0), 0);
    assert.equal(voucherAmount(30_000), 28_000, "28,571 → 28,000");
    assert.equal(voucherAmount(80_000), 76_000, "76,190 → 76,000");
    assert.equal(voucherAmount(10_500), 10_000);
    assert.equal(voucherAmount(1_000), 0, "952원은 절사");
    assert.equal(voucherAmount(1_050), 1_000);
    for (const c of [1_234, 30_000, 47_777, 99_999, 1_234_567]) {
      assert.equal(voucherAmount(c), Math.floor((c * 100) / 105 / 1000) * 1000, `${c}`);
      assert.equal(voucherAmount(c) % 1000, 0);
    }
    // 원가의 1,000원 미만만 깎인다
    for (const price of [1_000, 12_345, 99_900]) assert.ok(price - voucherAmount(goalWithFee(price)) < 1000, `${price}`);
  });

  it("지급 내역: 1만 원 단위는 고른 상품권, 1천 원 단위는 GS25 (5천·3천·1천 원권 최소 장수)", async () => {
    const v = await import("@/lib/voucherSplit");
    assert.deepEqual(v.splitVoucher(76_000), { main: 70_000, gs25: 6_000, gs25Pieces: [{ value: 5_000, count: 1 }, { value: 1_000, count: 1 }] });
    assert.equal(v.voucherSplitText("신세계 모바일상품권", 76_000), "신세계 모바일상품권 70,000원 + GS25 모바일 상품권 6,000원");
    assert.equal(v.voucherSplitText("신세계 모바일상품권", 70_000), "신세계 모바일상품권 70,000원", "잔액 0원이면 고른 상품권만");
    assert.equal(v.voucherSplitText("스타벅스 e카드", 8_000), "GS25 모바일 상품권 8,000원", "1만 원 미만은 GS25만");
    assert.equal(v.voucherSplitShort("신세계 모바일상품권", 76_000), "[신세계 모바일상품권 7만 원 + GS25 6천 원]");
    assert.equal(v.voucherSplitShort("스타벅스 e카드", 28_000), "[스타벅스 e카드 2만 원 + GS25 8천 원]");
    assert.equal(v.gs25PiecesText(9_000), "5천 원권 1장 + 3천 원권 1장 + 1천 원권 1장");
    assert.equal(v.gs25PiecesText(4_000), "3천 원권 1장 + 1천 원권 1장");
    for (let k = 1; k <= 9; k++) {
      const s = v.splitVoucher(k * 1000);
      assert.equal(s.gs25Pieces.reduce((n, p) => n + p.value * p.count, 0), k * 1000);
    }
  });
});

describe("텔레그램 알림", () => {
  it("환경변수가 없으면 보내지 않고 예외도 없다", async () => {
    const { sendTelegramAlert } = await import("@/lib/telegram");
    const saved = { token: process.env.TELEGRAM_BOT_TOKEN, chat: process.env.TELEGRAM_CHAT_ID };
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    try {
      assert.equal(await sendTelegramAlert("test"), false);
    } finally {
      if (saved.token) process.env.TELEGRAM_BOT_TOKEN = saved.token;
      if (saved.chat) process.env.TELEGRAM_CHAT_ID = saved.chat;
    }
  });

  it("발송이 실패해도 예외 없이 false", async () => {
    const { sendTelegramAlert } = await import("@/lib/telegram");
    const origFetch = globalThis.fetch;
    const saved = { token: process.env.TELEGRAM_BOT_TOKEN, chat: process.env.TELEGRAM_CHAT_ID };
    process.env.TELEGRAM_BOT_TOKEN = "x";
    process.env.TELEGRAM_CHAT_ID = "1";
    globalThis.fetch = (async () => {
      throw new TypeError("network down");
    }) as typeof fetch;
    try {
      assert.equal(await sendTelegramAlert("test"), false);
    } finally {
      globalThis.fetch = origFetch;
      if (saved.token) process.env.TELEGRAM_BOT_TOKEN = saved.token;
      else delete process.env.TELEGRAM_BOT_TOKEN;
      if (saved.chat) process.env.TELEGRAM_CHAT_ID = saved.chat;
      else delete process.env.TELEGRAM_CHAT_ID;
    }
  });

  it("메시지에 요청한 항목이 담긴다", async () => {
    const t = await import("@/lib/telegram");
    const done = t.giftCompletedMessage({
      shareId: "abcdefg",
      productName: "에어팟",
      productUrl: "https://example.com/p",
      total: 210_000,
      topupAmount: 10_000,
      shipping: { name: "민수", phone: "010-1111-2222", zonecode: "12345", address: "서울시", detail: "101호" },
    });
    for (const s of ["[🎉 선물 100% 완성 / 실물 발주 요망]", "에어팟", "210,000원", "차액 송금 10,000원", "민수 / 010-1111-2222", "(12345) 서울시 101호", "https://example.com/p"]) assert.ok(done.includes(s), s);
    const v = t.voucherRequestedMessage({ shareId: "abcdefg", productName: "에어팟", name: "민수", phone: "010-1111-2222", amount: 4_000, collected: 4_200, voucherType: "스타벅스 e카드" });
    for (const s of ["[🎁 모바일 상품권 전환 신청]", "민수 / 010-1111-2222", "4,000원", "스타벅스 e카드"]) assert.ok(v.includes(s), s);
    const c = t.giftCreatedMessage({ shareId: "abcdefg", ownerName: "민수", productName: "에어팟", goal: 210_000, deadline: Date.now() });
    for (const s of ["[🎁 새 위시리스트 생성]", "받는 사람: 민수", "선물 상품: 에어팟", "목표 금액: 210,000원", "마감일: ", "바로 확인: https://mogiving.app/f/abcdefg"]) assert.ok(c.includes(s), s);
    // 모든 운영 알림 링크는 정식 도메인(mogiving.app)으로 나간다
    const dep = t.depositSubmittedMessage({ shareId: "abcdefg", depositCode: "민수402", title: "생일", productName: "에어팟", nickname: "지수", amount: 5_000, kind: "gift" });
    const rep = t.giftReportedMessage({ shareId: "abcdefg", reason: "기타", detail: "" });
    for (const m of [done, v, dep, rep]) assert.ok(m.includes("https://mogiving.app/f/abcdefg") && !m.includes("vercel.app"), m);
    assert.ok(dep.includes("입금 확인: https://mogiving.app/admin"), dep);
  });
});
