import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/curation-request/route";
import { parseCurationRequest } from "@/lib/curationRequest";
import { curationRequestMessage } from "@/lib/telegram";

describe("parseCurationRequest", () => {
  it("상품 주소와 알림 받을 곳", () => {
    assert.deepEqual(parseCurationRequest({ url: " https://www.musinsa.com/products/123 ", contact: " @mogi  ving " }), {
      ok: true,
      value: { url: "https://www.musinsa.com/products/123", contact: "@mogi ving" },
    });
  });

  it("알림 받을 곳은 선택, 공유 글에서도 링크만 뽑는다", () => {
    const r = parseCurationRequest({ url: "[올리브영] 토너 패드 18,000원\nhttps://oliveyoung.co.kr/store/goods?goodsNo=A1" });
    assert.ok(r.ok);
    assert.equal(r.value.contact, "");
    assert.match(r.value.url, /^https:\/\/oliveyoung\.co\.kr\/store\/goods/);
  });

  it("주소가 아니거나 너무 길면 거절", () => {
    for (const url of ["", "  ", "선물 추천해 주세요", "javascript:alert(1)", 123, `https://a.com/${"x".repeat(1000)}`]) assert.deepEqual(parseCurationRequest({ url }), { ok: false, error: "bad_url" }, String(url));
    assert.deepEqual(parseCurationRequest({ url: "https://a.com/p", contact: "x".repeat(51) }), { ok: false, error: "bad_contact" });
    assert.deepEqual(parseCurationRequest({ url: "https://a.com/p", contact: 1 }), { ok: false, error: "bad_contact" });
  });
});

describe("POST /api/curation-request", () => {
  const realFetch = globalThis.fetch;
  const env = { ...process.env };
  let sent: { chat_id: string; text: string }[] = [];
  let ip = 0;

  beforeEach(() => {
    sent = [];
    process.env.TELEGRAM_BOT_TOKEN = "t";
    process.env.TELEGRAM_CHAT_ID = "c";
    globalThis.fetch = (async (_: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    process.env = { ...env };
  });

  // 테스트마다 다른 IP로 보내 호출 제한에 걸리지 않게 한다
  const post = (body: unknown, sameIp = false) =>
    POST(new NextRequest("http://localhost/api/curation-request", { method: "POST", body: JSON.stringify(body), headers: { "x-real-ip": `10.0.0.${sameIp ? 0 : ++ip}` } }));

  it("텔레그램으로 요청 상품 URL과 연락처를 보낸다", async () => {
    const res = await post({ url: "https://www.apple.com/kr/shop/buy-mac/macbook-air", contact: "@mogiving" });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chat_id, "c");
    assert.equal(sent[0].text, curationRequestMessage({ url: "https://www.apple.com/kr/shop/buy-mac/macbook-air", contact: "@mogiving" }));
    assert.match(sent[0].text, /^🙋 새 큐레이션 상품 요청\n요청 상품 URL: https:\/\/www\.apple\.com\/kr\/shop\/buy-mac\/macbook-air\n알림 받을 연락처: @mogiving$/);
  });

  it("잘못된 링크는 보내지 않는다", async () => {
    const res = await post({ url: "그냥 글" });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { ok: false, error: "bad_url" });
    assert.equal(sent.length, 0);
  });

  it("텔레그램 설정이 없으면 503", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    const res = await post({ url: "https://a.com/p" });
    assert.equal(res.status, 503);
  });

  it("같은 IP는 10분에 5건까지", async () => {
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await post({ url: "https://a.com/p" }, true)).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
  });
});
