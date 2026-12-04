import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { NextRequest } from "next/server";

/**
 * 다른 기기에서 받는 사람 화면 열기(/api/share/claim), 차액 입금 코드 발급 뒤 상품권 전환 막기(/api/voucher),
 * /admin 상품권 발송 완료 표시 — 로컬 파일 저장소로 확인한다
 */
describe("받는 사람 확인 · 차액 진행 중 상품권 차단 · 발송 완료", () => {
  let dir = "";
  let m: {
    share: typeof import("@/lib/shareStore");
    contrib: typeof import("@/lib/contributionStore");
    payment: typeof import("@/lib/paymentStore");
    claim: typeof import("@/lib/ownerClaim");
    claimRoute: typeof import("@/app/api/share/claim/route");
    voucherRoute: typeof import("@/app/api/voucher/route");
  };

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "mogiving-claim-"));
    process.env.SHARE_STORE_DIR = dir;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.TELEGRAM_BOT_TOKEN;
    process.env.SHARE_CLAIM_SECRET = "test-secret-0123456789abcdef";
    m = {
      share: await import("@/lib/shareStore"),
      contrib: await import("@/lib/contributionStore"),
      payment: await import("@/lib/paymentStore"),
      claim: await import("@/lib/ownerClaim"),
      claimRoute: await import("@/app/api/share/claim/route"),
      voucherRoute: await import("@/app/api/voucher/route"),
    };
  });
  after(() => rm(dir, { recursive: true, force: true }));

  const newGift = (shipping?: { name: string; phone: string; address: string; detail: string }) =>
    m.share.saveShare(
      {
        id: `f-${Math.random()}`,
        o: "예진",
        t: "생일 선물",
        r: 0,
        d: Date.now() + 3 * 86_400_000,
        p: { id: "p1", brand: "B", name: "선물", price: 47_619, emoji: "🎁", bg: "#fff", category: "기타", mall: "몰" } as never,
      },
      undefined,
      shipping,
    );

  const expire = async (id: string) => {
    const file = path.join(dir, "shares.json");
    const all = JSON.parse(await readFile(file, "utf8"));
    all[id].payload.d = Date.now() - 1000;
    await writeFile(file, JSON.stringify(all));
  };

  let ip = 0;
  const post = async (route: { POST: (r: NextRequest) => Promise<Response> }, url: string, body: unknown) => {
    const res = await route.POST(new NextRequest(`http://localhost${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", "x-real-ip": `10.0.0.${++ip}` } }));
    return { status: res.status, body: (await res.json()) as { ok: boolean; key?: string; error?: string } };
  };

  const SHIP = { name: "김예진", phone: "010-1234-5678", address: "서울시", detail: "101호" };

  it("수령 코드(원래 key)로 확인하면 그 key를 돌려주고, 틀리면 403", async () => {
    const g = await newGift();
    const ok = await post(m.claimRoute, "/api/share/claim", { shareId: g.id, code: g.key });
    assert.deepEqual([ok.status, ok.body.key], [200, g.key]);
    const bad = await post(m.claimRoute, "/api/share/claim", { shareId: g.id, code: "nope-nope-nope" });
    assert.deepEqual([bad.status, bad.body.error], [403, "wrong_code"]);
  });

  it("연락처 확인: 기간 종료 후, 이름·번호(하이픈·공백 무시)가 맞으면 확인 토큰 → 받는 사람으로 인정", async () => {
    const g = await newGift(SHIP);
    const early = await post(m.claimRoute, "/api/share/claim", { shareId: g.id, name: "김예진", phone: "01012345678" });
    assert.deepEqual([early.status, early.body.error], [409, "not_closed"]);
    await expire(g.id);
    const wrong = await post(m.claimRoute, "/api/share/claim", { shareId: g.id, name: "김예진", phone: "010-9999-9999" });
    assert.deepEqual([wrong.status, wrong.body.error], [403, "wrong_contact"]);
    const ok = await post(m.claimRoute, "/api/share/claim", { shareId: g.id, name: "김 예진", phone: "010 1234 5678" });
    assert.equal(ok.status, 200);
    const token = ok.body.key!;
    assert.ok(token.startsWith("cl1."));
    assert.equal(await m.share.verifyShareKey(g.id, token), true);
    // 다른 선물에는 쓸 수 없다
    const other = await newGift(SHIP);
    assert.equal(await m.share.verifyShareKey(other.id, token), false);
    // 받는 사람 화면용 참여 내역(닉네임·메시지)도 열린다
    await m.contrib.saveContribution(g.id, { nickname: "민지", message: "축하해", amount: 15_000 }).catch(() => undefined);
    const summary = await m.payment.getFundingSummary(g.id, token);
    assert.equal(summary?.amountsHidden, false);
  });

  it("배송지 없이 만든 선물은 연락처로 열 수 없다 (no_contact)", async () => {
    const g = await newGift();
    await expire(g.id);
    const r = await post(m.claimRoute, "/api/share/claim", { shareId: g.id, name: "누구", phone: "010-1111-2222" });
    assert.deepEqual([r.status, r.body.error], [409, "no_contact"]);
  });

  it("비밀값이 없으면 확인 토큰을 만들지도 받지도 않는다", () => {
    const saved = process.env.SHARE_CLAIM_SECRET;
    const token = m.claim.claimToken("abcdefg")!;
    delete process.env.SHARE_CLAIM_SECRET;
    try {
      assert.equal(m.claim.claimToken("abcdefg"), null);
      assert.equal(m.claim.isClaimToken("abcdefg", token), false);
    } finally {
      process.env.SHARE_CLAIM_SECRET = saved;
    }
    assert.equal(m.claim.isClaimToken("abcdefg", token), true);
    assert.equal(m.claim.isClaimToken("abcdefg", token.slice(0, -1) + "x"), false);
  });

  it("차액 입금 코드를 받으면 상품권 전환 409, 그 입금을 취소하면 다시 전환 가능 + 발송 완료 표시", async () => {
    const g = await newGift();
    await m.contrib.saveContribution(g.id, { nickname: "민지", message: "", amount: 30_000 });
    await expire(g.id);
    const order = await m.payment.createDepositOrder({ shareId: g.id, kind: "topup", nickname: "차액 결제", message: "", amount: 20_000 }, "예진");
    const summary = await m.payment.getFundingSummary(g.id, g.key);
    assert.equal(summary?.topup?.depositCode, order.depositCode);
    assert.equal((await m.payment.getFundingSummary(g.id))?.topup, undefined, "친구에게는 보이지 않는다");

    const voucher = { shareId: g.id, key: g.key, voucherType: "스타벅스 e카드", name: "예진", phone: "010-1234-5678" };
    const blocked = await post(m.voucherRoute, "/api/voucher", voucher);
    assert.deepEqual([blocked.status, blocked.body.error], [409, "topup_in_progress"]);

    await m.payment.cancelDepositOrder(order.orderId);
    const ok = await post(m.voucherRoute, "/api/voucher", voucher);
    assert.equal(ok.status, 200);

    const sent = await m.share.markVoucherSent(g.id);
    assert.ok(sent?.sentAt);
    const again = await m.share.markVoucherSent(g.id);
    assert.equal(again?.sentAt, sent!.sentAt, "두 번 눌러도 처음 시각 유지");
    const info = (await m.payment.getFundingSummary(g.id, g.key))?.voucher;
    assert.equal(info?.sentAt, sent!.sentAt);
    assert.equal((await m.payment.getFundingSummary(g.id))?.voucher?.sentAt, undefined, "친구에게는 발송 정보가 없다");
    assert.equal(await m.share.markVoucherSent((await newGift()).id), null, "신청이 없으면 null");
  });
});

describe("KST 날짜 표시 (서버 UTC와 브라우저 KST가 같은 글자)", () => {
  it("UTC 자정 직전·직후도 한국 날짜로", async () => {
    const f = await import("@/lib/format");
    const ts = Date.UTC(2026, 11, 4, 20, 5); // KST 12월 5일 05:05
    assert.equal(f.kstMonthDay(ts), "12.05.");
    assert.equal(f.kstDate(ts), "2026. 12. 5.");
    assert.equal(f.kstDateTime(ts), "12월 5일 오전 05:05");
    assert.equal(f.kstDateTime(Date.UTC(2026, 11, 5, 6, 30)), "12월 5일 오후 03:30");
    assert.equal(f.kstDateTime(Date.UTC(2026, 11, 5, 3, 0)), "12월 5일 오후 12:00");
  });
});
