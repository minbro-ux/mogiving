import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/curation-request/route";
import { curationAlertText, parseCurationAlert, parseCurationCallback, parseCurationRequest } from "@/lib/curationRequest";
import { sendTelegramAlert } from "@/lib/telegram";
import { unescapeSurrogates } from "@/lib/unicodeText";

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
  let sent: { chat_id: string; text: string; reply_markup?: { inline_keyboard: { text: string; callback_data: string }[][] } }[] = [];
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
    assert.match(sent[0].text, /^🙋 새 큐레이션 상품 요청\n요청 상품 URL: https:\/\/www\.apple\.com\/kr\/shop\/buy-mac\/macbook-air\n알림 받을 연락처: @mogiving\n요청 ID: [a-z0-9]{10}$/);
    // 승인·반려 버튼의 요청 ID = 본문의 요청 ID → 리스너가 본문에서 URL을 다시 읽는다
    const request = parseCurationAlert(sent[0].text);
    assert.equal(request?.url, "https://www.apple.com/kr/shop/buy-mac/macbook-air");
    const buttons = sent[0].reply_markup?.inline_keyboard[0] ?? [];
    assert.deepEqual(buttons.map((b) => b.text), ["✅ 승인 및 등록", "❌ 반려"]);
    assert.deepEqual(buttons.map((b) => parseCurationCallback(b.callback_data)), [
      { action: "approve", id: request?.id },
      { action: "reject", id: request?.id },
    ]);
    assert.ok(buttons.every((b) => Buffer.byteLength(b.callback_data) <= 64));
  });

  it("발송 본문의 깨진 이모지 이스케이프는 실제 문자로 바꿔 보낸다", async () => {
    assert.ok(await sendTelegramAlert("\\uD83C\\uDF89 선물 완성"));
    assert.equal(sent[0].text, "🎉 선물 완성");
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

describe("텔레그램 알림 본문 ↔ 버튼", () => {
  const text = curationAlertText({ id: "abc123xyz0", url: "https://a.com/p/1", contact: "" });

  it("본문에서 요청 ID·URL을 다시 읽는다", () => {
    assert.match(text, /알림 받을 연락처: 입력 안 함/);
    assert.deepEqual(parseCurationAlert(text), { id: "abc123xyz0", url: "https://a.com/p/1" });
  });

  it("첫 줄은 실제 이모지 🙋", () => {
    assert.equal(text.split("\n")[0], "\u{1F64B} 새 큐레이션 상품 요청");
    assert.ok(!text.includes("\\u"));
  });

  it("우리 형식이 아니거나 URL이 없으면 null", () => {
    assert.equal(parseCurationAlert("아무 메시지 https://a.com/p"), null);
    assert.equal(parseCurationAlert(text.replace("https://a.com/p/1", "그냥 글")), null);
    assert.equal(parseCurationAlert(undefined), null);
  });

  it("요청 ID가 깨지거나 없으면 id는 null, URL은 그대로", () => {
    assert.deepEqual(parseCurationAlert(text.replace("abc123xyz0", "ABC")), { id: null, url: "https://a.com/p/1" });
    assert.deepEqual(parseCurationAlert(text.split("\n").slice(0, 3).join("\n")), { id: null, url: "https://a.com/p/1" });
  });
});

describe("callback_query 메시지 파싱 (2026-12-05 '요청 정보를 읽지 못했어요' 회귀)", () => {
  // 운영에서 실제로 텔레그램에 저장된 본문: 이모지가 이스케이프 글자 그대로 나갔다
  const brokenFromProd =
    "\\uD83D\\uDE4B 새 큐레이션 상품 요청\n요청 상품 URL: https://www.apple.com/kr/shop/buy-airpods/airpods-pro-3\n알림 받을 연락처: 입력 안 함\n요청 ID: nmccxe7xf2";

  it("깨진 이모지 본문도 읽는다", () => {
    assert.ok(brokenFromProd.startsWith("\\uD83D"));
    assert.deepEqual(parseCurationAlert(brokenFromProd), { id: "nmccxe7xf2", url: "https://www.apple.com/kr/shop/buy-airpods/airpods-pro-3" });
  });

  it("URL 줄 형식이 달라도 URL 엔티티에서 꺼낸다", () => {
    const t = "🙋 새 큐레이션 상품 요청\n상품: https://www.musinsa.com/products/123 (요청)\n요청 ID: abc123xyz0";
    const offset = t.indexOf("https://");
    assert.deepEqual(parseCurationAlert(t, [{ type: "url", offset, length: "https://www.musinsa.com/products/123".length }]), { id: "abc123xyz0", url: "https://www.musinsa.com/products/123" });
    assert.deepEqual(parseCurationAlert("🙋 새 큐레이션 상품 요청\n상품 보기", [{ type: "text_link", offset: 14, length: 5, url: "https://a.com/x" }]), { id: null, url: "https://a.com/x" });
  });

  it("엔티티도 없으면 본문의 첫 https:// 주소", () => {
    assert.deepEqual(parseCurationAlert("🙋 새 큐레이션 상품 요청\n링크 https://a.com/y 입니다"), { id: null, url: "https://a.com/y" });
  });
});

describe("unescapeSurrogates", () => {
  it("글자 그대로 남은 서로게이트 이스케이프만 실제 문자로", () => {
    assert.equal(unescapeSurrogates("\\uD83C\\uDF89 완성 \\uD83D\\uDE4B"), "🎉 완성 🙋");
    assert.equal(unescapeSurrogates("일반 \\u0041 글자 🙋"), "일반 \\u0041 글자 🙋");
  });

  it("callback_data 형식", () => {
    assert.deepEqual(parseCurationCallback("approve_curation:abc123xyz0"), { action: "approve", id: "abc123xyz0" });
    assert.deepEqual(parseCurationCallback("reject_curation:abc123xyz0"), { action: "reject", id: "abc123xyz0" });
    for (const bad of ["approve_curation:", "delete_curation:abc123xyz0", "approve_curation:abc123xyz0;rm", 1]) assert.equal(parseCurationCallback(bad), null);
  });
});
