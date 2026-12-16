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

  it("동시에 8명이 만들어도 정확히 5명만 무료, 나머지는 5%", async () => {
    const made = await Promise.all(Array.from({ length: 8 }, () => share.saveShare(payload(12_345))));
    assert.deepEqual(made.map((m) => m.goal).sort((a, b) => a - b), [...Array(5).fill(12_345), ...Array(3).fill(13_000)]);
    assert.equal(await share.freeFeeSlotsLeft(), 0);
  });

  it("이전에 만든 선물은 자리를 차지하지 않고 수수료도 그대로", async () => {
    const old = await share.saveShare(payload(10_000), undefined, undefined, false);
    assert.equal(old.goal, 10_500);
    assert.equal(await share.freeFeeSlotsLeft(), 5);
    const again = await share.saveShare(payload(10_000), old);
    assert.equal(again.feePercent, 5, "갱신으로 무료가 되지 않는다");
  });

  it("무료 선물은 링크를 갱신해도 무료이고 자리를 더 쓰지 않는다", async () => {
    const a = await share.saveShare(payload(10_000));
    const b = await share.saveShare(payload(10_000), a);
    assert.deepEqual([b.id, b.feePercent, b.goal], [a.id, 0, 10_000]);
    assert.equal(await share.freeFeeSlotsLeft(), 4);
  });

  it("클라이언트가 보낸 무료 표시는 믿지 않고, 공개 정보에도 나가지 않는다", async () => {
    const r = await share.saveShare(payload(10_000, { g: 10_000, a: 0, f: 0 }), undefined, undefined, false);
    assert.equal(r.feePercent, 5);
    assert.equal((await contrib.getContributionSummary(r.id))?.feePercent, 5);
    assert.equal("x" in (await share.getShare(r.id))!, false);
  });

  it("무료 선물: 선물 금액만 모이면 완성, 상품권은 모인 금액 그대로(1,000원 단위)", async () => {
    const a = await share.saveShare(payload(10_000));
    await contrib.saveContribution(a.id, { nickname: "a", message: "", amount: 4_200 });
    assert.equal((await payment.fundingAvailability(a.id))?.remaining, 5_800);
    const all = JSON.parse(await readFile(file(), "utf8"));
    all[a.id].payload.d = Date.now() - 1000;
    await writeFile(file(), JSON.stringify(all));
    const v = await share.convertShareVoucher(a.id, { type: "스타벅스 e카드", name: "민수", phone: "010-1234-5678" });
    assert.equal("request" in v && v.request.amount, 4_000);

    const b = await share.saveShare(payload(10_000));
    assert.equal((await contrib.saveContribution(b.id, { nickname: "a", message: "", amount: 10_000 })).completedNow, true);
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
      out.push(require("@/lib/shareStore"));
    }
    return out;
  };

  it("서버 20대가 동시에 저장해도 5명을 넘지 않고, 세기에 실패하면 5%로 만든다", async () => {
    const rows: Row[] = [];
    let countFails = false;
    let countBlind = false;
    let rpcArgs: { p_fee_percent?: number } = {};
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      await new Promise((r) => setTimeout(r, Math.random() * 15));
      const json = (v: unknown, status = 200) => new Response(status === 201 ? null : JSON.stringify(v), { status });
      const u = decodeURIComponent(String(url));
      const id = /[?&]id=eq\.([^&]+)/.exec(u)?.[1];
      if (u.includes("/rpc/")) {
        rpcArgs = JSON.parse(String(init.body));
        return json({ result: "converted", request: { type: "t", name: "n", phone: "p", amount: 4_200, collected: 4_200, requestedAt: 1 } });
      }
      if (init.method === "POST") {
        rows.push(JSON.parse(String(init.body)));
        return json(null, 201);
      }
      if (init.method === "PATCH") {
        Object.assign(rows.find((r) => r.id === id)!, JSON.parse(String(init.body)));
        return json([{}]);
      }
      if (u.includes("payload->x->>f=eq.0")) return countFails ? json({}, 500) : countBlind ? json([]) : json(rows.filter((r) => r.payload.x?.f === 0).slice(0, 6));
      return json(rows.filter((r) => r.id === id));
    }) as typeof fetch;

    const list = await servers(20);
    assert.equal(new Set(list).size, 20);
    const made = await Promise.all(list.map((s) => s.saveShare(payload(10_000))));
    const free = rows.filter((r) => r.payload.x?.f === 0);
    assert.ok(free.length <= 5, `${free.length}`);
    for (const m of made) {
      const row = rows.find((r) => r.id === m.id)!;
      assert.equal(row.goal, m.goal);
      assert.equal(row.payload.x?.g, m.goal);
      assert.equal(m.goal, row.payload.x?.f === 0 ? 10_000 : 10_500);
    }
    // 동시에 되돌려 남은 자리는 다음 사람이 이어 받아 정확히 5자리가 찬다
    for (let i = 0; i < 7; i++) await list[0].saveShare(payload(10_000));
    assert.equal(rows.filter((r) => r.payload.x?.f === 0).length, 5);

    const freeId = rows.find((r) => r.payload.x?.f === 0)!.id;
    const v = await list[0].convertShareVoucher(freeId, { type: "t", name: "n", phone: "p" });
    assert.equal(rpcArgs.p_fee_percent, 0);
    assert.equal("request" in v && v.request.amount, 4_000);
    await list[0].convertShareVoucher(rows.find((r) => r.payload.x?.f !== 0)!.id, { type: "t", name: "n", phone: "p" });
    assert.equal(rpcArgs.p_fee_percent, 5);

    rows.length = 0;
    countBlind = true;
    assert.equal((await list[0].saveShare(payload(10_000))).feePercent, 5, "방금 만든 선물이 안 세어지면 5%");
    assert.equal(rows[0].goal, 10_500);
    countBlind = false;
    countFails = true;
    const e = console.error;
    console.error = () => {};
    assert.equal((await list[0].saveShare(payload(10_000))).feePercent, 5);
    console.error = e;
  });
});
