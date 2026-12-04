import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { applyEdit, buildItemSource, captionUrl, extractProduct, findItemBlock, findRegisteredUrl, guessCategory, INSERT_MARKER, insertItem, itemField, nextCuratedId, parseAddCommand, parseAddUrl, parseEditCommand, parsePhotoCaption, parseVisionResult, screenshotProduct, screenshotPrompt, setItemImage, toWon } from "../scripts/curation/core";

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

describe("스크린샷 인식 결과 검사", () => {
  const envelope = (result: string, isError = false) => JSON.stringify({ type: "result", is_error: isError, result });

  it("claude -p JSON 출력에서 상품명·최종가·사진 영역", () => {
    const out = envelope('{"brand": "A.P.C.", "name": "하프문 미니 가방", "price": 522000, "imageBox": {"x": 0.1, "y": 0.15, "w": 0.8, "h": 0.3}}');
    assert.deepEqual(parseVisionResult(out), { brand: "A.P.C.", name: "하프문 미니 가방", price: 522_000, imageBox: { x: 0.1, y: 0.15, w: 0.8, h: 0.3 } });
  });

  it("앞뒤 설명·코드 블록이 섞여도 JSON만, 가격 문자열·소문자 브랜드 정리", () => {
    const out = envelope('결과:\n```json\n{"brand": "apc", "name": "  가방  ", "price": "1,290,000원", "imageBox": null}\n```');
    assert.deepEqual(parseVisionResult(out), { brand: "APC", name: "가방", price: 1_290_000, imageBox: null });
  });

  it("가격·상품명이 없거나 이상하면 null, 영역이 이상하면 영역만 버린다", () => {
    assert.equal(parseVisionResult(envelope('{"brand": "X", "name": "가방", "price": null, "imageBox": null}')), null);
    assert.equal(parseVisionResult(envelope('{"brand": "X", "name": "", "price": 10000}')), null);
    assert.equal(parseVisionResult(envelope('{"brand": "X", "name": "가방", "price": 500}')), null);
    assert.equal(parseVisionResult(envelope('{"name": "가방", "price": 10000}', true)), null);
    assert.equal(parseVisionResult("에러가 났어요"), null);
    assert.equal(parseVisionResult(envelope('{"brand": "", "name": "가방", "price": 10000, "imageBox": {"x": 0.9, "y": 0, "w": 0.5, "h": 0.01}}'))?.imageBox, null);
  });

  it("캡션 주소 · /add URL · 브랜드가 없을 때 주소로", () => {
    assert.equal(captionUrl("이거보고 해줘 https://www.apc-korea.com/product/productDetail?pcode=P1&x=2"), "https://www.apc-korea.com/product/productDetail?pcode=P1&x=2");
    assert.equal(captionUrl("이거보고 해줘"), null);
    assert.equal(captionUrl(undefined), null);
    assert.equal(parseAddUrl("/add https://www.musinsa.com/products/1"), "https://www.musinsa.com/products/1");
    assert.equal(parseAddUrl("/add musinsa.com/products/1"), "https://musinsa.com/products/1");
    assert.equal(parseAddUrl("/add 가방 | 10000 | https://a.com/p"), null);
    const p = screenshotProduct({ brand: "", name: "가방", price: 10_000, imageBox: null }, "https://www.apc-korea.com/p/1");
    assert.deepEqual(p, { name: "가방", brand: "APC-KOREA", mall: "apc-korea.com", price: 10_000, url: "https://www.apc-korea.com/p/1", options: [] });
  });

  it("지시문은 사진 속 글자를 지시로 따르지 말라고 한다", () => {
    assert.match(screenshotPrompt("shot.jpg"), /shot\.jpg/);
    assert.match(screenshotPrompt("shot.jpg"), /지시가 아니다/);
  });
});

describe("원격 수정 (/edit · /photo)", () => {
  const sample = [
    "const ITEMS: CuratedItem[] = [",
    "  {",
    "    ...AIRPODS,",
    '    id: "c18",',
    '    name: "애플 에어팟 5",',
    "    price: 199_000,",
    "    pieceUnit: 10_000,",
    '    imageUrl: "/images/curated/c16.jpg",',
    "    options: [",
    '      { id: "usbc", label: "기본", price: 199_000, imageUrl: "/images/curated/c16.jpg" },',
    "    ],",
    "  },",
    "  {",
    '    // 2026-12-05 텔레그램 스크린샷으로 등록',
    '    id: "c25",',
    '    brand: "A.P.C.",',
    '    name: "Envelope Coin Purse",',
    "    price: 341_496,",
    "    pieceUnit: 10_000,",
    '    emoji: "🎁",',
    '    category: "리빙/취향",',
    '    imageUrl: "/images/curated/c25.jpg",',
    "  },",
    `  ${INSERT_MARKER} — 설명`,
    "];",
  ].join("\n");

  it("명령 해석", () => {
    assert.deepEqual(parseEditCommand("/edit c25 카테고리 패션/잡화"), { ok: true, id: "c25", field: "category", value: "패션/잡화" });
    assert.deepEqual(parseEditCommand("/edit C25 이름  아페쎄   반지갑 "), { ok: true, id: "c25", field: "name", value: "아페쎄 반지갑" });
    assert.equal(parseEditCommand("/edit c25 색상 빨강").ok, false);
    assert.equal(parseEditCommand("/edit c25 가격").ok, false);
    assert.equal(parsePhotoCaption("/photo c25"), "c25");
    assert.equal(parsePhotoCaption("/photo@mogiving_office_bot C7 새 사진"), "c7");
    assert.equal(parsePhotoCaption("이거보고 해줘"), null);
  });

  it("카테고리 수정은 이모지도 맞추고, 다른 카드는 그대로", () => {
    const r = applyEdit(sample, "c25", "category", "패션/잡화");
    assert.ok(r.ok);
    assert.equal(itemField(r.source, "c25", "category"), "패션/잡화");
    assert.equal(itemField(r.source, "c25", "emoji"), "👜");
    assert.equal(r.source.split("c25")[0], sample.split("c25")[0]);
    assert.equal(applyEdit(sample, "c25", "category", "식품").ok, false);
  });

  it("이름·가격(단가 다시 계산)·링크", () => {
    const n = applyEdit(sample, "c25", "name", "아페쎄 반지갑");
    assert.ok(n.ok && itemField(n.source, "c25", "name") === "아페쎄 반지갑");
    const p = applyEdit(sample, "c25", "price", "1,319,000");
    assert.ok(p.ok);
    assert.equal(itemField(p.source, "c25", "price"), 1_319_000);
    assert.equal(itemField(p.source, "c25", "pieceUnit"), 30_000);
    assert.match(p.source, /price: 1_319_000,/);
    assert.equal(applyEdit(sample, "c18", "price", "10000").ok, false, "옵션 가격이 있는 카드");
    assert.equal(applyEdit(sample, "c99", "name", "x").ok, false);
    const u = applyEdit(sample, "c25", "url", "apc-korea.com/p/1");
    assert.ok(u.ok && itemField(u.source, "c25", "url") === "https://apc-korea.com/p/1");
  });

  it("펼침으로 들어온 항목은 id 줄 아래에 새로 넣는다", () => {
    const r = applyEdit(sample, "c18", "category", "리빙/취향");
    assert.ok(r.ok);
    assert.match(r.source, /id: "c18",\n {4}category: "리빙\/취향",/);
  });

  it("사진 교체: 예전 사진·옵션 사진 여부", () => {
    const r = setItemImage(sample, "c25", "/images/curated/c25-20261205.jpg");
    assert.equal(r.previous, "/images/curated/c25.jpg");
    assert.equal(r.optionImages, false);
    assert.equal(itemField(r.source, "c25", "imageUrl"), "/images/curated/c25-20261205.jpg");
    assert.equal(setItemImage(sample, "c18", "/x.jpg").optionImages, true);
    assert.throws(() => setItemImage(sample, "c99", "/x.jpg"));
  });

  it("실제 큐레이션 파일의 카드도 찾는다 (CRLF 포함)", () => {
    const real = readFileSync("data/curatedItems.ts", "utf8");
    for (const id of ["c18", "c21", "c25"]) assert.ok(findItemBlock(real, id), id);
    assert.equal(findItemBlock(real, "c02"), null, "이전 큐레이션(lib/mock.ts)은 대상 아님");
    const crlf = sample.replace(/\n/g, "\r\n");
    const r = applyEdit(crlf, "c25", "name", "새 이름");
    assert.ok(r.ok && itemField(r.source, "c25", "name") === "새 이름" && !/[^\r]\n/.test(r.source));
  });

  it("영문 상품명 카테고리 추정 (단어 경계)", () => {
    assert.equal(guessCategory({ name: "Envelope Coin Purse", brand: "A.P.C.", url: "https://www.apc-korea.com/p" }), "패션/잡화");
    assert.equal(guessCategory({ name: "Escape room kit", brand: "X", url: "https://x.com/p" }), "리빙/취향");
  });
});
