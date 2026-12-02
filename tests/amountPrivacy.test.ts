import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

/** 공개 참여 내역에서 다른 친구의 금액이 보이지 않는지 (약관 제7조 제4항) */
describe("참여 금액 비공개", () => {
  let dir: string;
  let mods: {
    share: typeof import("@/lib/shareStore");
    payment: typeof import("@/lib/paymentStore");
    contribute: typeof import("@/lib/contribute");
  };

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "mogiving-privacy-"));
    process.env.SHARE_STORE_DIR = dir;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    mods = {
      share: await import("@/lib/shareStore"),
      payment: await import("@/lib/paymentStore"),
      contribute: await import("@/lib/contribute"),
    };
  });
  after(() => rm(dir, { recursive: true, force: true }));

  it("친구에게는 금액이 0으로 가려지고, 수령인과 보낸 사람(내 주문 번호)만 금액을 받는다", async () => {
    const link = await mods.share.saveShare({
      id: "p1",
      o: "예진",
      t: "생일",
      r: 0,
      d: Date.now() + 3 * 24 * 60 * 60 * 1000,
      p: { id: "x", brand: "", name: "에어팟", price: 100_000, emoji: "🎧", bg: "#fff", category: "기타", mall: "기타" } as never,
    });
    const a = await mods.payment.createDepositOrder({ shareId: link.id, kind: "gift", nickname: "민수", message: "축하", amount: 10_000 }, "예진");
    const b = await mods.payment.createDepositOrder({ shareId: link.id, kind: "gift", nickname: "지영", message: "생축", amount: 30_000 }, "예진");
    await mods.payment.confirmDepositOrder(a.orderId);
    await mods.payment.confirmDepositOrder(b.orderId);

    // 친구(키 없음): 총액은 보이고 사람별 금액·이름·메시지는 가려진다
    const friend = (await mods.payment.getFundingSummary(link.id))!;
    assert.equal(friend.collected, 40_000);
    assert.equal(friend.amountsHidden, true);
    assert.deepEqual(
      friend.contributions.map((c) => [c.amount, c.nickname, c.message]),
      [
        [0, "", ""],
        [0, "", ""],
      ],
    );
    assert.equal(friend.mine, undefined);

    // 수령인(키 있음): 전부 보인다
    const owner = (await mods.payment.getFundingSummary(link.id, link.key))!;
    assert.equal(owner.amountsHidden, false);
    assert.deepEqual(owner.contributions.map((c) => c.amount).sort((x, y) => x - y), [10_000, 30_000]);

    // 보낸 사람: 자기 주문 번호로 자기 결과만 받는다. 형식이 틀린 번호는 무시한다
    const sender = (await mods.payment.getFundingSummary(link.id, undefined, [a.orderId, "dp_bad", "' or 1=1"]))!;
    assert.equal(sender.mine?.length, 1);
    assert.equal(sender.mine?.[0].orderId, a.orderId);
    assert.equal(sender.mine?.[0].status, "confirmed");
    assert.equal(sender.mine?.[0].recordedAmount, 10_000);
    assert.ok(sender.mine?.[0].contributionId);

    // 다른 선물의 주문 번호로는 아무것도 받지 못한다
    const other = await mods.share.saveShare({ id: "p2", o: "하은", t: "생일", r: 0, d: Date.now() + 86_400_000, p: { id: "y", brand: "", name: "향수", price: 50_000, emoji: "🌸", bg: "#fff", category: "기타", mall: "기타" } as never });
    assert.deepEqual((await mods.payment.getFundingSummary(other.id, undefined, [a.orderId]))!.mine, []);

    // 친구 화면: 총액(조각·달성률)은 그대로, 내 몫은 실제 금액, 다른 친구는 남은 총액을 똑같이 나눈 값
    const mineStored = { id: sender.mine![0].contributionId!, nickname: "민수", message: "축하", amount: 10_000, createdAt: Date.now() };
    const ps = mods.contribute.participantsFromSummary(friend, [mineStored]);
    assert.equal(ps.reduce((s, p) => s + p.amount, 0), 40_000);
    const me = ps.find((p) => p.isMe)!;
    assert.equal(me.amount, 10_000);
    assert.equal(me.nickname, "민수");
    assert.equal(ps.find((p) => !p.isMe)!.amount, 30_000);
  });
});
