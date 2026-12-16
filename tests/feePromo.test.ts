import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import type { SharePayload } from "@/lib/share";

/** 선착순 수수료 무료 — 로컬 파일 저장소와, 동시에 여러 서버가 저장하는 상황을 흉내 낸 가짜 Supabase로 확인한다 */
const payload = (price: number, x?: unknown): SharePayload =>
  ({ id: "f1", o: "민수", t: "생일", r: 0, d: Date.now() + 3 * 86_400_000, p: { id: "p1", brand: "b", name: "선물", price, emoji: "🎁", bg: "#fff", category: "기타", mall: "기타" }, ...(x ? { x } : {}) }) as never;

describe("선착순 수수료 무료", () => {
  let dir = "";
  let share: typeof import("@/lib/shareStore");
  let contrib: typeof import("@/lib/contributionStore");
  let payment: typeof import("@/lib/paymentStore");
  const file = () => path.join(dir, "shares.json");

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "mogiving-promo-"));
    process.env.SHARE_STORE_DIR = dir;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    share = await import("@/lib/shareStore");
    contrib = await import("@/lib/contributionStore");
    payment = await import("@/lib/paymentStore");
  });
  beforeEach(() => writeFile(file(), "{}"));
  after(() => rm(dir, { recursive: true, force: true }));

  const edit = async (id: string, fn: (e: { payload: SharePayload }) => void) => {
    const all = JSON.parse(await readFile(file(), "utf8"));
    fn(all[id]);
    await writeFile(file(), JSON.stringify(all));
  };

  it("링크를 만들기만 하면 항상 5%이고 자리도 쓰지 않는다 (무료 표시를 보내도 무시)", async () => {
    const r = await share.saveShare(payload(10_000, { g: 10_000, a: 0, f: 0 }));
    assert.deepEqual([r.feePercent, r.goal], [5, 10_500]);
    assert.equal((await contrib.getContributionSummary(r.id))?.feePercent, 5);
    assert.equal("x" in (await share.getShare(r.id))!, false);
    assert.equal(await share.freeFeeSlotsLeft(), 5);
  });

  it("운영자가 적용한 선물만 무료가 되고, 5명까지만 되고, 취소하면 자리가 돌아온다", async () => {
    const made = [];
    for (let i = 0; i < 7; i++) made.push(await share.saveShare(payload(12_345)));
    const r = await Promise.all(made.slice(0, 6).map((m) => share.applyFreeFee(m.id)));
    assert.deepEqual(r, ["applied", "applied", "applied", "applied", "applied", "full"]);
    const goals = await Promise.all(made.map(async (m) => (await contrib.getContributionSummary(m.id))!.goal));
    assert.deepEqual(goals, [...Array(5).fill(12_345), 13_000, 13_000]);
    assert.equal(await share.applyFreeFee(made[0].id), "already");
    assert.equal(await share.cancelFreeFee(made[0].id), "canceled");
    assert.equal((await contrib.getContributionSummary(made[0].id))?.goal, 13_000);
    assert.equal(await share.cancelFreeFee(made[0].id), "already");
    assert.equal(await share.applyFreeFee(made[5].id), "applied");
    assert.equal(await share.applyFreeFee("zzzzzzz"), "full");
  });

  it("무료가 된 뒤 만든 기기가 링크를 갱신해도 무료가 유지된다", async () => {
    const a = await share.saveShare(payload(10_000));
    await share.applyFreeFee(a.id);
    const b = await share.saveShare(payload(10_000), a);
    assert.deepEqual([b.id, b.feePercent, b.goal], [a.id, 0, 10_000]);
  });

  it("기간이 끝났거나 이미 선물 금액만큼 모인 선물, 없는 선물은 바꾸지 않는다", async () => {
    const a = await share.saveShare(payload(10_000));
    await contrib.saveContribution(a.id, { nickname: "a", message: "", amount: 10_000 });
    assert.equal(await share.applyFreeFee(a.id), "closed");
    const b = await share.saveShare(payload(10_000));
    await edit(b.id, (e) => (e.payload.d = Date.now() - 1000));
    assert.equal(await share.applyFreeFee(b.id), "closed");
    assert.equal(await share.applyFreeFee("zzzzzzz"), "not_found");
    assert.equal(await share.freeFeeSlotsLeft(), 5);
  });

  it("모으는 중에 무료가 되면 남은 금액이 줄고, 상품권은 모인 금액 그대로(1,000원 단위)", async () => {
    const a = await share.saveShare(payload(10_000));
    await contrib.saveContribution(a.id, { nickname: "a", message: "", amount: 4_200 });
    assert.equal(await share.applyFreeFee(a.id), "applied");
    assert.equal((await payment.fundingAvailability(a.id))?.remaining, 5_800);
    await edit(a.id, (e) => (e.payload.d = Date.now() - 1000));
    const v = await share.convertShareVoucher(a.id, { type: "스타벅스 e카드", name: "민수", phone: "010-1234-5678" });
    assert.equal("request" in v && v.request.amount, 4_000);
  });

  it("DM으로 받은 글에서 선물 코드를 찾는다", () => {
    assert.equal(share.shareIdFromText(" https://www.mogiving.app/f/aB3xK9p "), "aB3xK9p");
    assert.equal(share.shareIdFromText("예진님의 위시리스트\nhttps://www.mogiving.app/f/aB3xK9p?x=1"), "aB3xK9p");
    assert.equal(share.shareIdFromText("aB3xK9p"), "aB3xK9p");
    assert.equal(share.shareIdFromText("https://instagram.com/p/abc"), null);
  });
});

describe("선착순 수수료 무료 — Supabase, 서로 다른 서버", () => {
  type Row = { id: string; payload: SharePayload; goal: number | null };
  const realFetch = globalThis.fetch;
  after(() => {
    globalThis.fetch = realFetch;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  /** 같은 모듈을 다시 불러와 서버가 여러 대인 상황(각자 자기 대기열)을 만든다 */
  const servers = async (n: number) => {
    process.env.SUPABASE_URL = "http://fake.local";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "k";
    const file = require.resolve("@/lib/shareStore");
    const out: (typeof import("@/lib/shareStore"))[] = [];
    for (let i = 0; i < n; i++) {
      delete require.cache[file];
      delete require.cache[require.resolve("@/lib/contributionStore")];
      out.push(require("@/lib/shareStore"));
    }
    return out;
  };

  it("여러 서버에서 동시에 적용해도 5명을 넘지 않고, 세기가 잘못되면 되돌린다", async () => {
    type Full = Row & { collected_amount: number; gift_status: string };
    const rows: Full[] = [];
    let countBlind = false;
    let rpcArgs: { p_fee_percent?: number } = {};
    globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
      await new Promise((r) => setTimeout(r, Math.random() * 15));
      const json = (v: unknown, status = 200) => new Response(status === 201 ? null : JSON.stringify(v), { status });
      const u = decodeURIComponent(String(url));
      if (u.includes("/mogiving_contributions")) return json([]);
      if (u.includes("/rpc/")) {
        rpcArgs = JSON.parse(String(init.body));
        return json({ result: "converted", request: { type: "t", name: "n", phone: "p", amount: 4_200, collected: 4_200, requestedAt: 1 } });
      }
      if (init.method === "POST") {
        rows.push({ collected_amount: 0, gift_status: "ACTIVE", ...JSON.parse(String(init.body)) });
        return json(null, 201);
      }
      const id = /[?&]id=eq\.([^&]+)/.exec(u)?.[1];
      const lt = /collected_amount=lt\.(\d+)/.exec(u)?.[1];
      const hit = rows.filter(
        (r) =>
          (!id || r.id === id) &&
          (!u.includes("f=eq.0") || r.payload.x?.f === 0) &&
          (!u.includes("f=is.null") || r.payload.x?.f === undefined) &&
          (!u.includes("gift_status=eq.ACTIVE") || r.gift_status === "ACTIVE") &&
          (!lt || r.collected_amount < Number(lt)),
      );
      if (init.method === "PATCH") {
        hit.forEach((r) => Object.assign(r, JSON.parse(String(init.body))));
        return json(hit);
      }
      if (!id && countBlind) return json([]);
      return json(hit.slice(0, 6));
    }) as typeof fetch;

    const list = await servers(20);
    const made = await Promise.all(list.map((s) => s.saveShare(payload(10_000))));
    assert.ok(rows.every((r) => r.goal === 10_500 && r.payload.x?.f === undefined));
    const free = () => rows.filter((r) => r.payload.x?.f === 0);
    const res = await Promise.all(list.map((s, i) => s.applyFreeFee(made[i].id)));
    assert.ok(free().length <= 5, `${free().length}`);
    assert.equal(res.filter((r) => r === "applied").length, free().length);
    for (const m of made) await list[0].applyFreeFee(m.id);
    assert.equal(free().length, 5);
    for (const r of rows) assert.deepEqual([r.goal, r.payload.x?.g], r.payload.x?.f === 0 ? [10_000, 10_000] : [10_500, 10_500]);

    // 만든 기기의 갱신과 무료 적용이 겹쳐도 무료가 풀리거나 새 링크가 생기지 않는다
    await list[0].cancelFreeFee(free()[0].id);
    const target = made.find((m) => !free().some((r) => r.id === m.id))!;
    const [upd, applied] = await Promise.all([list[1].saveShare(payload(10_000), target), list[2].applyFreeFee(target.id)]);
    assert.equal(applied, "applied");
    assert.equal(upd.id, target.id);
    assert.equal(rows.length, 20);
    const row = rows.find((r) => r.id === target.id)!;
    assert.deepEqual([row.payload.x?.f, row.goal], [0, 10_000]);

    const v = await list[0].convertShareVoucher(target.id, { type: "t", name: "n", phone: "p" });
    assert.equal(rpcArgs.p_fee_percent, 0);
    assert.equal("request" in v && v.request.amount, 4_000);

    for (const r of free()) await list[0].cancelFreeFee(r.id);
    countBlind = true;
    assert.equal(await list[0].applyFreeFee(target.id), "full");
    assert.equal(free().length, 0);
  });
});
