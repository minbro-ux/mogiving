import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { buildItemSource, extractProduct, findRegisteredUrl, guessCategory, INSERT_MARKER, insertItem, nextCuratedId, parseAddCommand, toWon } from "../scripts/curation/core";

const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;

describe("extractProduct", () => {
  it("JSON-LD Product: 상품명·브랜드·KRW 정가·사진", () => {
    const html = `<html><head><meta property="og:site_name" content="Apple (KR)"><meta property="og:title" content="AirPods Pro 3 구입하기">${ld({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "AirPods Pro 3",
      brand: { "@type": "Brand", name: "Apple" },
      image: "https://cdn.example.com/a.jpg",
      offers: [{ "@type": "Offer", priceCurrency: "KRW", price: 369000 }],
    })}</head></html>`;
    assert.deepEqual(extractProduct(html, "https://www.apple.com/kr/shop/buy-airpods/airpods-pro-3"), {
      name: "AirPods Pro 3",
      brand: "APPLE",
      mall: "Apple Store",
      price: 369_000,
      url: "https://www.apple.com/kr/shop/buy-airpods/airpods-pro-3",
      imageUrl: "https://cdn.example.com/a.jpg",
      options: [],
    });
  });

  it("같은 사이트의 canonical 주소를 쓴다 (다른 사이트면 무시)", () => {
    const html = (href: string) => `<link rel="canonical" href="${href}">${ld({ "@type": "Product", name: "AirPods 5", offers: { priceCurrency: "KRW", price: 199000 } })}`;
    assert.equal(extractProduct(html("https://www.apple.com/kr/shop/buy-airpods/airpods-5"), "https://apple.com/kr/shop/buy-airpods/airpods-4?x=1")?.url, "https://www.apple.com/kr/shop/buy-airpods/airpods-5");
    assert.equal(extractProduct(html("https://evil.example/p"), "https://www.apple.com/kr/a")?.url, "https://www.apple.com/kr/a");
  });

  it("ProductGroup 변형은 옵션별 가격 (상품명 반복은 걷어낸다)", () => {
    const html = ld({
      "@type": "ProductGroup",
      name: "iPad Air",
      brand: "Apple",
      hasVariant: [
        { "@type": "Product", name: "iPad Air 13 Wi-Fi 128GB - Blue", color: "Blue", offers: { priceCurrency: "KRW", price: "1549000.00" } },
        { "@type": "Product", name: "iPad Air 11 Wi-Fi 128GB - Blue", color: "Blue", offers: { priceCurrency: "KRW", price: "1249000.00" } },
        { "@type": "Product", color: "Purple", size: "11", offers: { priceCurrency: "KRW", price: "1249000.00" } },
        { "@type": "Product", name: "해외 변형", offers: { priceCurrency: "USD", price: "599" } },
      ],
    });
    const p = extractProduct(html, "https://www.apple.com/kr/shop/buy-ipad/ipad-air");
    assert.equal(p?.price, 1_249_000);
    assert.deepEqual(p?.options, [
      { label: "11 Wi-Fi 128GB - Blue", price: 1_249_000 },
      { label: "11 / Purple", price: 1_249_000 },
      { label: "13 Wi-Fi 128GB - Blue", price: 1_549_000 },
    ]);
  });

  it("JSON-LD가 없으면 og 제목·product:price 메타, 옵션 select는 같은 가격", () => {
    const html = `<html><head><meta property="og:title" content="베이직 로고 후드 - 무신사"><meta property="og:site_name" content="무신사"><meta property="product:price:amount" content="89,000"><meta property="product:price:currency" content="KRW"><meta property="og:image" content="/img/hood.jpg"></head>
      <body><select id="product_option_id1"><option value="*">- [필수] 옵션 선택 -</option><option>블랙</option><option>그레이</option></select></body></html>`;
    const p = extractProduct(html, "https://www.musinsa.com/products/1");
    assert.equal(p?.name, "베이직 로고 후드");
    assert.equal(p?.mall, "무신사");
    assert.equal(p?.price, 89_000);
    assert.equal(p?.imageUrl, "https://www.musinsa.com/img/hood.jpg");
    assert.deepEqual(p?.options, [
      { label: "블랙", price: 89_000 },
      { label: "그레이", price: 89_000 },
    ]);
  });

  it("정가나 상품명이 없거나 원화가 아니거나 차단 페이지면 null (→ /add 안내)", () => {
    assert.equal(extractProduct(`<title>Just a moment...</title>`, "https://a.com/p"), null);
    assert.equal(extractProduct(`<meta property="og:title" content="좋은 상품">`, "https://a.com/p"), null);
    assert.equal(extractProduct(ld({ "@type": "Product", name: "X", offers: { priceCurrency: "USD", price: 100 } }), "https://a.com/p"), null);
  });

  it("toWon", () => {
    assert.equal(toWon("1,290,000원"), 1_290_000);
    assert.equal(toWon(" ₩39,000 "), 39_000);
    assert.equal(toWon("500"), undefined);
    assert.equal(toWon("가격문의"), undefined);
  });
});

describe("/add 명령", () => {
  it("상품명 | 가격 | URL", () => {
    assert.deepEqual(parseAddCommand("/add 몽클레르 울 비니 | 590,000 | https://www.moncler.com/ko-kr/p/1"), {
      ok: true,
      value: { name: "몽클레르 울 비니", brand: "MONCLER", mall: "moncler.com", price: 590_000, url: "https://www.moncler.com/ko-kr/p/1", options: [] },
    });
    const withBrand = parseAddCommand("/add@mogiving_office_bot 니트 | 129000원 | musinsa.com/products/9 | 마뗑킴");
    assert.ok(withBrand.ok);
    assert.equal(withBrand.value.brand, "마뗑킴");
    assert.equal(withBrand.value.url, "https://musinsa.com/products/9");
  });

  it("형식이 틀리면 이유", () => {
    for (const t of ["/add", "/add 이름 | 가격", "/add 이름 | 무료 | https://a.com/p", "/add 이름 | 10000 | 주소아님"]) assert.equal(parseAddCommand(t).ok, false, t);
  });
});

describe("curatedItems.ts 편집", () => {
  const source = readFileSync("data/curatedItems.ts", "utf8");
  const legacy = readFileSync("lib/mock.ts", "utf8");

  it("다음 id는 이전 큐레이션까지 포함해 가장 큰 번호 + 1", () => {
    assert.equal(nextCuratedId(`id: "c09", id: "c24"`, `id: "c30"`), "c31");
    assert.match(nextCuratedId(source, legacy), /^c\d{2,}$/);
  });

  it("이미 있는 상품 주소 찾기 (www·끝 슬래시 무시)", () => {
    assert.equal(findRegisteredUrl(source, "https://apple.com/kr/shop/buy-airpods/airpods-pro-3/"), "https://www.apple.com/kr/shop/buy-airpods/airpods-pro-3");
    assert.equal(findRegisteredUrl(source, "https://www.musinsa.com/products/1"), undefined);
  });

  it("코드 생성 → 표시 줄 위에 삽입 (단가는 큐레이션 규칙)", () => {
    const item = buildItemSource({
      id: "c99",
      product: { name: 'Say "hi"', brand: "TEST", mall: "Test", price: 849_000, url: "https://a.com/p", options: [{ label: "A", price: 849_000 }, { label: "B", price: 900_000 }] },
      category: "테크",
      imageUrl: "/images/curated/c99.jpg",
      note: "테스트",
    });
    assert.match(item, /name: "Say \\"hi\\"",/);
    assert.match(item, /pieceUnit: 20_000,/);
    assert.match(item, /\{ id: "o2", label: "B", price: 900_000 \},/);
    const next = insertItem(source, item);
    assert.ok(next.indexOf('id: "c99"') < next.indexOf(INSERT_MARKER));
    assert.equal(next.length, source.length + item.length + (source.includes("\r\n") ? item.split("\n").length - 1 + 2 : 1));
    assert.throws(() => insertItem("no marker", item));
  });

  it("카테고리 추정", () => {
    assert.equal(guessCategory({ name: "AirPods 4", brand: "APPLE", url: "https://www.apple.com/kr/airpods-4" }), "테크");
    assert.equal(guessCategory({ name: "토너 패드", brand: "OLIVEYOUNG", url: "https://www.oliveyoung.co.kr/x" }), "향수/뷰티");
    assert.equal(guessCategory({ name: "후드티", brand: "STUSSY", url: "https://kr.stussy.com/x" }), "패션/잡화");
    assert.equal(guessCategory({ name: "캔들", brand: "X", url: "https://x.com/c" }), "리빙/취향");
  });
});
