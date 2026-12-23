import { goalWithFee } from "@/lib/fee";
import { pieceInfo } from "@/lib/pieces";
import type { Product } from "@/lib/types";

/**
 * 1020·대학생 타깃 '원클릭 큐레이션'.
 * 상품을 고르고 이름·날짜만 넣으면 10초 만에 위시리스트 링크가 만들어진다 (components/ShopScreen.tsx).
 *
 * - 상품 하나 = 메인 카드 하나. 가격이 다른 구성·색상은 options로 묶는다 (카드에는 가장 낮은 가격 "199,000원~")
 * - price: 선물 가격(원가). 옵션이 있으면 옵션별 price가 우선한다.
 *   선물 총액은 여기에 플랫폼 수수료 5%를 더해 100원 단위로 올린 금액 (lib/fee.ts goalWithFee)
 * - pieceUnit: 1조각 단가. 조각 수 = 선물 총액 ÷ 단가 (올림). 옵션 중 가장 비싼 것도 50조각을 넘지 않는
 *   가장 작은 단가를 CURATED_PIECE_UNITS(1만·2만·3만·5만 원)에서 고른다 = curatedPieceUnit(최고가) (tests/curatedItems.test.ts가 확인).
 *   1회 최대 선물 금액(5만 원)을 넘는 단가는 조각 선택이 막히므로 쓰지 않는다. 5만 원으로도 50조각을 넘으면 5만 원 (아이패드 프로 13형 53조각)
 * - url / purchaseUrl: 운영자가 실물을 발주할 때 여는 구매처 (관리자 화면 '상품 구매하러 가기')
 * - imageUrl: 공식몰 대표 사진을 public/images/curated/에 흰 배경으로 저장해 연결한다 (외부 CDN 핫링크 금지).
 *   사진이 없으면 이모지 썸네일(bg 배경)로 보인다
 *
 * 옵션을 고르면 위시리스트에는 옵션이 반영된 상품(id `<상품 id>-<옵션 id>`, 이름 `상품명 (옵션)`)이 들어간다.
 * 공유 링크는 이 id로 상품을 다시 찾으므로, 옵션 id는 한 번 배포하면 바꾸지 말 것.
 * 내린 상품·옵션은 id를 유지한 채 lib/mock.ts LEGACY_PRODUCTS로 옮겨야 기존 공유 링크가 복원된다
 */

export const CURATED_CATEGORIES = ["전체", "테크", "향수/뷰티", "패션/잡화", "리빙/취향"] as const;
export type CuratedCategory = (typeof CURATED_CATEGORIES)[number];

/** 가격이 달라질 수 있는 큐레이션 옵션 (구성·색상 등) */
export type CuratedOption = {
  id: string;
  label: string;
  price: number;
  imageUrl?: string;
  purchaseUrl?: string;
  /** 이 옵션만 다른 조각 단가가 필요할 때 (없으면 상품의 pieceUnit) */
  pieceUnit?: CuratedItem["pieceUnit"];
};

/** 메인 카드 한 장. options가 없으면 예전처럼 단일 상품이다 */
export type CuratedItem = Omit<Product, "options" | "curated" | "category" | "mall"> & {
  mall: string;
  category: Exclude<CuratedCategory, "전체">;
  pieceUnit: CuratedPieceUnit;
  options?: CuratedOption[];
  /** 카드 왼쪽 위 스티커 (BEST · HOT · PICK) */
  tag?: string;
};

const APPLE = { brand: "APPLE", bg: "#EEF0F2", category: "테크", mall: "Apple Store" } as const;
const AIRPODS = { ...APPLE, emoji: "🎧" } as const;

const ITEMS: CuratedItem[] = [
  /* ---------------------------------- 테크 ---------------------------------- */
  {
    ...AIRPODS,
    id: "c18",
    name: "애플 에어팟 5",
    price: 199_000,
    pieceUnit: 10_000,
    url: "https://www.apple.com/kr/shop/buy-airpods/airpods-5",
    imageUrl: "/images/curated/c16.jpg",
    tag: "BEST",
    options: [
      // 선물 총액 209,000원 → 1만 원 × 21조각
      { id: "usbc", label: "기본 (USB-C 충전 케이스)", price: 199_000, imageUrl: "/images/curated/c16.jpg" },
      // 선물 총액 240,500원 → 1만 원 × 25조각 (마지막 조각 500원)
      { id: "wireless", label: "무선 충전 케이스 모델", price: 229_000, imageUrl: "/images/curated/c17.jpg" },
    ],
  },
  {
    ...AIRPODS,
    id: "c19",
    name: "애플 에어팟 프로 3",
    price: 369_000,
    pieceUnit: 10_000,
    url: "https://www.apple.com/kr/shop/buy-airpods/airpods-pro-3",
    imageUrl: "/images/curated/c19.jpg",
    // 한국 공식 출고가 (apple.com/kr 2026-12-04). 선물 총액 387,500원 → 1만 원 × 39조각 (마지막 조각 7,500원)
    options: [{ id: "base", label: "기본 모델 (USB-C MagSafe 충전 케이스)", price: 369_000 }],
  },
  {
    ...AIRPODS,
    id: "c20",
    name: "애플 에어팟 맥스 2",
    price: 849_000,
    // 선물 총액 891,500원 → 1만 원이면 90조각이라 2만 원 × 45조각 (마지막 조각 11,500원)
    pieceUnit: 20_000,
    url: "https://www.apple.com/kr/shop/buy-airpods/airpods-max-2",
    imageUrl: "/images/curated/c20-midnight.jpg",
    tag: "PICK",
    // 한국 공식 출고가 (apple.com/kr 2026-12-04), 색상 동일가
    options: [
      { id: "midnight", label: "미드나이트", price: 849_000, imageUrl: "/images/curated/c20-midnight.jpg" },
      { id: "starlight", label: "스타라이트", price: 849_000, imageUrl: "/images/curated/c20-starlight.jpg" },
      { id: "blue", label: "블루", price: 849_000, imageUrl: "/images/curated/c20-blue.jpg" },
      { id: "purple", label: "퍼플", price: 849_000, imageUrl: "/images/curated/c20-purple.jpg" },
      { id: "orange", label: "오렌지", price: 849_000, imageUrl: "/images/curated/c20-orange.jpg" },
      // (PRODUCT)RED 에디션. apple.com/kr 표기 "실버 (RED)", 다른 색상과 같은 가격 (2026-12-04)
      { id: "red", label: "실버 (RED)", price: 849_000, imageUrl: "/images/curated/c20-red.jpg" },
    ],
  },

  /* ---------------------- 아이패드 (apple.com/kr Wi‑Fi·스탠다드 글래스 정가, 2026-12-04) ---------------------- */
  {
    ...APPLE,
    emoji: "📱",
    id: "c21",
    name: "애플 아이패드 프로",
    price: 1_999_000,
    // 1회 최대 선물 금액이 5만 원(lib/policy MAX_GIFT_AMOUNT)이라 조각 단가는 5만 원으로 두고 조각으로 고를 수 있게 한다.
    // 13형(선물 총액 2,624,000원)은 53조각으로 50조각을 넘지만, 조각 선택을 살리려고 사용자 결정으로 5만 원 유지 (2026-12-04)
    pieceUnit: 50_000,
    url: "https://www.apple.com/kr/shop/buy-ipad/ipad-pro",
    imageUrl: "/images/curated/c21-11-spaceblack.jpg",
    options: [
      { id: "11-256-spaceblack", label: "11형 · 256GB · 스페이스 블랙", price: 1_999_000, imageUrl: "/images/curated/c21-11-spaceblack.jpg" },
      { id: "11-256-silver", label: "11형 · 256GB · 실버", price: 1_999_000, imageUrl: "/images/curated/c21-11-silver.jpg" },
      { id: "11-512-spaceblack", label: "11형 · 512GB · 스페이스 블랙", price: 2_349_000, imageUrl: "/images/curated/c21-11-spaceblack.jpg" },
      { id: "11-512-silver", label: "11형 · 512GB · 실버", price: 2_349_000, imageUrl: "/images/curated/c21-11-silver.jpg" },
      { id: "13-256-spaceblack", label: "13형 · 256GB · 스페이스 블랙", price: 2_499_000, imageUrl: "/images/curated/c21-13-spaceblack.jpg" },
      { id: "13-256-silver", label: "13형 · 256GB · 실버", price: 2_499_000, imageUrl: "/images/curated/c21-13-silver.jpg" },
    ],
  },
  {
    ...APPLE,
    emoji: "📱",
    id: "c22",
    name: "애플 아이패드 에어",
    price: 1_249_000,
    // 최고가 13형 선물 총액 1,626,500원 → 3만 원이면 55조각이라 5만 원 단위
    pieceUnit: 50_000,
    url: "https://www.apple.com/kr/shop/buy-ipad/ipad-air",
    imageUrl: "/images/curated/c22-11-space-gray.jpg",
    options: [
      { id: "11-128-spacegray", label: "11형 · 128GB · 스페이스 그레이", price: 1_249_000, imageUrl: "/images/curated/c22-11-space-gray.jpg" },
      { id: "11-128-blue", label: "11형 · 128GB · 블루", price: 1_249_000, imageUrl: "/images/curated/c22-11-blue.jpg" },
      { id: "11-128-purple", label: "11형 · 128GB · 퍼플", price: 1_249_000, imageUrl: "/images/curated/c22-11-purple.jpg" },
      { id: "11-128-starlight", label: "11형 · 128GB · 스타라이트", price: 1_249_000, imageUrl: "/images/curated/c22-11-starlight.jpg" },
      { id: "11-256-spacegray", label: "11형 · 256GB · 스페이스 그레이", price: 1_419_000, imageUrl: "/images/curated/c22-11-space-gray.jpg" },
      { id: "13-128-spacegray", label: "13형 · 128GB · 스페이스 그레이", price: 1_549_000, imageUrl: "/images/curated/c22-13-space-gray.jpg" },
    ],
  },
  {
    ...APPLE,
    emoji: "📱",
    id: "c23",
    name: "애플 아이패드",
    price: 749_000,
    // 최고가 256GB 선물 총액 965,000원 → 2만 원 × 49조각
    pieceUnit: 20_000,
    url: "https://www.apple.com/kr/shop/buy-ipad/ipad",
    imageUrl: "/images/curated/c23-blue.jpg",
    options: [
      { id: "128-blue", label: "128GB · 블루", price: 749_000, imageUrl: "/images/curated/c23-blue.jpg" },
      { id: "128-pink", label: "128GB · 핑크", price: 749_000, imageUrl: "/images/curated/c23-pink.jpg" },
      { id: "128-yellow", label: "128GB · 옐로우", price: 749_000, imageUrl: "/images/curated/c23-yellow.jpg" },
      { id: "128-silver", label: "128GB · 실버", price: 749_000, imageUrl: "/images/curated/c23-silver.jpg" },
      { id: "256-blue", label: "256GB · 블루", price: 919_000, imageUrl: "/images/curated/c23-blue.jpg" },
      { id: "256-silver", label: "256GB · 실버", price: 919_000, imageUrl: "/images/curated/c23-silver.jpg" },
    ],
  },
  {
    ...APPLE,
    emoji: "📱",
    id: "c24",
    name: "애플 아이패드 미니",
    price: 1_149_000,
    // 최고가 256GB 선물 총액 1,385,000원 → 3만 원 × 47조각
    pieceUnit: 30_000,
    // 구매 링크는 요청받은 소개 페이지 (구매 페이지는 /kr/shop/buy-ipad/ipad-mini)
    url: "https://www.apple.com/kr/ipad-mini/",
    imageUrl: "/images/curated/c24-midnight.jpg",
    // 2026-12-04 한국 스토어 색상은 미드나이트·스타라이트 2종뿐 (스페이스 그레이·블루·퍼플은 판매하지 않음)
    options: [
      { id: "128-midnight", label: "128GB · 미드나이트", price: 1_149_000, imageUrl: "/images/curated/c24-midnight.jpg" },
      { id: "128-starlight", label: "128GB · 스타라이트", price: 1_149_000, imageUrl: "/images/curated/c24-starlight.jpg" },
      { id: "256-midnight", label: "256GB · 미드나이트", price: 1_319_000, imageUrl: "/images/curated/c24-midnight.jpg" },
      { id: "256-starlight", label: "256GB · 스타라이트", price: 1_319_000, imageUrl: "/images/curated/c24-starlight.jpg" },
    ],
  },
  {
    // 2026-12-05 텔레그램 스크린샷으로 등록
    id: "c25",
    brand: "A.P.C.",
    name: "Envelope Coin Purse",
    price: 341_496,
    pieceUnit: 10_000,
    emoji: "👜",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "apc-korea.com",
    url: "https://www.apc-korea.com/product/productDetail?pcode=P000133355&dispCtgrNo=44398",
    imageUrl: "/images/curated/c25-20261205.jpg",
  },
  {
    // 2026-12-13 K2 공식몰(k-village) 판매가 465,000원 (정상가 540,000원), 3색 × 사이즈 95~120 전 옵션 동일가
    // 2026-12-19 공식몰 재고 대조: 베이지 110 품절 → 내림 (lib/mock.ts LEGACY_PRODUCTS의 c26-110). 재입고되면 soldOut에서 빼고 LEGACY에서도 지운다
    // 칩이 단일 선택이라 "색상 / 사이즈"로 묶는다. 처음 배포한 베이지 옵션 id("95"~"120")는 공유 링크 복원용이라 유지
    id: "c26",
    brand: "K2",
    name: "K2 솔라스피어 이그니스 W/S 다운",
    price: 465_000,
    pieceUnit: 10_000,
    emoji: "🧥",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "k-village.co.kr",
    url: "https://www.k-village.co.kr/goods/KMW26551JS",
    // 메인 카드 사진은 블랙, 기본 선택 옵션(첫 옵션)은 베이지
    imageUrl: "/images/curated/c26-black.jpg",
    options: [
      { idPrefix: "", label: "D/GRAYISH BEIGE", image: "c26.jpg", url: "https://www.k-village.co.kr/goods/KMW26551JS", soldOut: ["110"] },
      { idPrefix: "charcoal-", label: "URBAN CHARCOAL", image: "c26-charcoal.jpg", url: "https://www.k-village.co.kr/goods/KMW265519C", soldOut: [] as string[] },
      { idPrefix: "black-", label: "BLACK", image: "c26-black.jpg", url: "https://www.k-village.co.kr/goods/KMW26551Z1", soldOut: [] as string[] },
    ].flatMap((color) =>
      ["95", "100", "105", "110", "115", "120"].filter((size) => !color.soldOut.includes(size)).map((size) => ({
        id: `${color.idPrefix}${size}`,
        label: `${color.label} / ${size}`,
        price: 465_000,
        imageUrl: `/images/curated/${color.image}`,
        purchaseUrl: color.url,
      })),
    ),
  },
  {
    // 2026-12-13 K2 공식몰(k-village) 판매가 314,000원 (정상가 359,000원), 5색 전 옵션 동일가
    // 2026-12-19 공식몰 사이즈·재고 대조: 90은 블랙에만 있고, 블루 그레이 120은 품절 → 나머지 색 90과 블루 그레이 120을 내림 (lib/mock.ts LEGACY_PRODUCTS)
    id: "c27",
    brand: "K2",
    name: "K2 에어로스피어 ZERO",
    price: 314_000,
    pieceUnit: 10_000,
    emoji: "🧥",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "k-village.co.kr",
    url: "https://www.k-village.co.kr/goods/KMU26543BH",
    imageUrl: "/images/curated/c27-bluegray.jpg",
    options: [
      { key: "bluegray", label: "Blue GRAY", code: "KMU26543BH", sizes: ["95", "100", "105", "110", "115"] },
      { key: "earthstone", label: "Earth stone", code: "KMU26543JX", sizes: ["95", "100", "105", "110", "115", "120"] },
      { key: "orange", label: "D/Orange", code: "KMU26543O7", sizes: ["95", "100", "105", "110", "115", "120"] },
      { key: "silver", label: "SILVER", code: "KMU26543SV", sizes: ["95", "100", "105", "110", "115", "120"] },
      { key: "black", label: "Black", code: "KMU26543Z1", sizes: ["90", "95", "100", "105", "110", "115", "120"] },
    ].flatMap((color) =>
      color.sizes.map((size) => ({
        id: `${color.key}-${size}`,
        label: `${color.label} · ${size}`,
        price: 314_000,
        imageUrl: `/images/curated/c27-${color.key}.jpg`,
        purchaseUrl: `https://www.k-village.co.kr/goods/${color.code}`,
      })),
    ),
  },
  {
    // 2026-12-17 운영자가 알려준 판매가·사진으로 등록 (네이버 스토어는 자동 조회 불가). 선물 총액 876,800원 → 2만 원 × 44조각 (마지막 조각 16,800원)
    id: "c28",
    brand: "DJI",
    name: "DJI Osmo Pocket 4 크리에이터 콤보 짐벌 카메라",
    price: 835_000,
    pieceUnit: 20_000,
    emoji: "📷",
    bg: "#EEF0F2",
    category: "테크",
    mall: "DJI 공식스토어",
    url: "https://brand.naver.com/dji/products/13369098681",
    imageUrl: "/images/curated/c28.jpg",
  },
  {
    // 2026-12-17 운영자가 확인한 판매가로 등록 (네이버 스토어는 자동 조회 불가). 선물 총액 1,049,000원 → 3만 원 × 35조각 (마지막 조각 29,000원)
    // 예전 공유 링크용 p19(lib/mock.ts)와 같은 상품이지만 id는 새로 쓴다
    id: "c29",
    brand: "DJI",
    name: "DJI Osmo Pocket 4P 브이로그 콤보 짐벌 카메라",
    price: 999_000,
    pieceUnit: 30_000,
    emoji: "📷",
    bg: "#EEF0F2",
    category: "테크",
    mall: "DJI 공식스토어",
    url: "https://brand.naver.com/dji/products/13641244812",
    imageUrl: "/images/curated/c29.jpg",
  },
  {
    // 2026-12-17 다이슨 공식몰(dyson.co.kr) 판매가 599,000원, 3색 동일가 (2026-12-19 확인: 세라믹 핑크·블루/코퍼 할인가 439,000원 종료)
    // 선물 총액 629,000원 → 2만 원 × 32조각 (마지막 조각 9,000원)
    // 처음엔 버건디 우드 단일 상품(id "c30")으로 배포 → 같은 날 색상 옵션으로 묶음. 예전 "c30" 링크는 lib/mock.ts LEGACY_PRODUCTS가 복원
    id: "c30",
    brand: "DYSON",
    name: "다이슨 슈퍼소닉 뉴럴 헤어드라이어와 보관 케이스",
    price: 599_000,
    pieceUnit: 20_000,
    emoji: "💨",
    bg: "#EEF0F2",
    category: "테크",
    mall: "dyson.co.kr",
    url: "https://www.dyson.co.kr/supersonic-nural-burgundy-wood",
    imageUrl: "/images/curated/c30.jpg",
    options: [
      { id: "burgundy-wood", label: "버건디 우드", price: 599_000, imageUrl: "/images/curated/c30.jpg", purchaseUrl: "https://www.dyson.co.kr/supersonic-nural-burgundy-wood" },
      { id: "ceramic-pink", label: "세라믹 핑크/로즈 골드", price: 599_000, imageUrl: "/images/curated/c30-ceramic-pink.jpg", purchaseUrl: "https://www.dyson.co.kr/supersonic-nural-ceramic-pink-with-case" },
      { id: "blue-copper", label: "블루/코퍼", price: 599_000, imageUrl: "/images/curated/c30-blue-copper.jpg", purchaseUrl: "https://www.dyson.co.kr/supersonic-nural-straight-wavy-prussian-blue-rich-copper" },
    ],
  },
  {
    // 2026-12-17 다이슨 공식몰(dyson.co.kr) 판매가 699,000원 (권장소비자가 879,000원), 3색 동일가. 에어랩 현행 대표 모델(코안다2x, 스트레이트 앤 웨이비)
    // 선물 총액 734,000원 → 2만 원 × 37조각 (마지막 조각 14,000원)
    id: "c31",
    brand: "DYSON",
    name: "다이슨 에어랩 코안다2x 멀티 스타일러 앤 드라이어",
    price: 699_000,
    pieceUnit: 20_000,
    emoji: "💨",
    bg: "#EEF0F2",
    category: "테크",
    mall: "dyson.co.kr",
    url: "https://www.dyson.co.kr/airwrap-co-anda2x-straight-wavy-burgundy-wood",
    imageUrl: "/images/curated/c31-burgundy-wood.jpg",
    options: [
      { id: "burgundy-wood", label: "버건디 우드", price: 699_000, imageUrl: "/images/curated/c31-burgundy-wood.jpg", purchaseUrl: "https://www.dyson.co.kr/airwrap-co-anda2x-straight-wavy-burgundy-wood" },
      { id: "ceramic-pink", label: "세라믹 핑크/로즈 골드", price: 699_000, imageUrl: "/images/curated/c31-ceramic-pink.jpg", purchaseUrl: "https://www.dyson.co.kr/airwrap-co-anda2x-straight-wavy-ceramic-pink-rose-gold-2026" },
      { id: "jasper-plum", label: "재스퍼 플럼", price: 699_000, imageUrl: "/images/curated/c31-jasper-plum.jpg", purchaseUrl: "https://www.dyson.co.kr/airwrap-co-anda2x-straight-wavy-jasper-plum-2026" },
    ],
  },
  {
    // 2026-12-17 다이슨 공식몰(dyson.co.kr) 판매가 689,000원 (권장소비자가 699,000원), 3색 동일가. 스트레이트 앤 웨이비 구성 (2026-12-19 확인: 버건디 우드 할인가 549,000원 종료)
    // 선물 총액 723,500원 → 2만 원 × 37조각 (마지막 조각 3,500원)
    id: "c32",
    brand: "DYSON",
    name: "다이슨 에어랩 i.d. 멀티 스타일러 앤 드라이어",
    price: 689_000,
    pieceUnit: 20_000,
    emoji: "💨",
    bg: "#EEF0F2",
    category: "테크",
    mall: "dyson.co.kr",
    url: "https://www.dyson.co.kr/airwrap-id-multi-styler-dryer-straight-wavy-burgundy-wood",
    imageUrl: "/images/curated/c32-burgundy-wood.jpg",
    options: [
      { id: "burgundy-wood", label: "버건디 우드", price: 689_000, imageUrl: "/images/curated/c32-burgundy-wood.jpg", purchaseUrl: "https://www.dyson.co.kr/airwrap-id-multi-styler-dryer-straight-wavy-burgundy-wood" },
      { id: "ceramic-pink", label: "세라믹 핑크/로즈 골드", price: 689_000, imageUrl: "/images/curated/c32-ceramic-pink.jpg", purchaseUrl: "https://www.dyson.co.kr/airwrap-id-multi-styler-dryer-straight-wavy-ceramic-pink" },
      { id: "blue-copper", label: "블루/코퍼", price: 689_000, imageUrl: "/images/curated/c32-blue-copper.jpg", purchaseUrl: "https://www.dyson.co.kr/airwrap-id-multi-styler-dryer-straight-wavy-prussian-blue-rich-copper" },
    ],
  },
  {
    // 2026-12-18 스톤헨지 공식몰(cafe24 option_stock_data) 판매가: 로즈골드·옐로우골드 698,000원, 화이트골드 713,000원, 사이즈 5~25호 전 옵션 판매 중
    // 각인(안각인 +10,000원)은 문구 입력이 필요해 '미사용' 기준. 공식몰 기준 로즈골드 11호만 일반 배송, 나머지는 주문 제작
    // 선물 총액 732,900원(로즈·옐로우) → 2만 원 × 37조각 (마지막 조각 12,900원) / 748,700원(화이트) → 2만 원 × 38조각 (마지막 조각 8,700원)
    // 제품 단독 사진은 로즈골드 1장뿐이라 모든 옵션이 같은 사진을 쓴다
    id: "c33",
    brand: "STONEHENGE",
    name: "스톤헨지 14K 골드 반지 SA26D40U",
    price: 698_000,
    pieceUnit: 20_000,
    emoji: "💍",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "stonehenge.co.kr",
    url: "https://stonehenge.co.kr/product/detail.html?product_no=6859&cate_no=29&display_group=1",
    imageUrl: "/images/curated/c33.jpg",
    options: [
      { key: "rose", label: "로즈골드", price: 698_000 },
      { key: "yellow", label: "옐로우골드", price: 698_000 },
      { key: "white", label: "화이트골드", price: 713_000 },
    ].flatMap((color) =>
      Array.from({ length: 21 }, (_, i) => `${i + 5}`).map((size) => ({
        id: `${color.key}-${size}`,
        label: `${color.label} / ${size}호`,
        price: color.price,
      })),
    ),
  },
  {
    // 2026-12-18 스톤헨지 공식몰 판매가: 로즈골드·옐로우골드 498,000원, 화이트골드 513,000원, 사이즈 5~20호 전 옵션 판매 중 (옐로우골드 11호만 일반 배송)
    // 선물 총액 522,900원 → 2만 원 × 27조각 (마지막 조각 2,900원) / 538,700원(화이트) → 2만 원 × 27조각 (마지막 조각 18,700원)
    // 제품 단독 사진은 옐로우골드 1장뿐이라 모든 옵션이 같은 사진을 쓴다
    id: "c34",
    brand: "STONEHENGE",
    name: "스톤헨지 14K 골드 반지 SA26C49U",
    price: 498_000,
    pieceUnit: 20_000,
    emoji: "💍",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "stonehenge.co.kr",
    url: "https://stonehenge.co.kr/product/detail.html?product_no=6827",
    imageUrl: "/images/curated/c34.jpg",
    options: [
      { key: "yellow", label: "옐로우골드", price: 498_000 },
      { key: "rose", label: "로즈골드", price: 498_000 },
      { key: "white", label: "화이트골드", price: 513_000 },
    ].flatMap((color) =>
      Array.from({ length: 16 }, (_, i) => `${i + 5}`).map((size) => ({
        id: `${color.key}-${size}`,
        label: `${color.label} / ${size}호`,
        price: color.price,
      })),
    ),
  },
  {
    // 2026-12-18 스톤헨지 공식몰 판매가: 로즈골드·옐로우골드 618,000원, 화이트골드 633,000원, 사이즈 5~20호 전 옵션 판매 중 (로즈골드 11호만 일반 배송)
    // 공식몰 이름 앞의 착용 연예인 표기는 뺐다. 각인(+10,000원)은 문구 입력이 필요해 '미사용' 기준
    // 선물 총액 648,900원 → 2만 원 × 33조각 (마지막 조각 8,900원) / 664,700원(화이트) → 2만 원 × 34조각 (마지막 조각 4,700원)
    // 대표 사진은 모델 컷이라 추가 이미지의 제품 단독 컷(로즈골드)을 쓴다
    id: "c35",
    brand: "STONEHENGE",
    name: "스톤헨지 14K 골드 반지 SA26B28U",
    price: 618_000,
    pieceUnit: 20_000,
    emoji: "💍",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "stonehenge.co.kr",
    url: "https://stonehenge.co.kr/product/detail.html?product_no=6783",
    imageUrl: "/images/curated/c35.jpg",
    options: [
      { key: "rose", label: "로즈골드", price: 618_000 },
      { key: "yellow", label: "옐로우골드", price: 618_000 },
      { key: "white", label: "화이트골드", price: 633_000 },
    ].flatMap((color) =>
      Array.from({ length: 16 }, (_, i) => `${i + 5}`).map((size) => ({
        id: `${color.key}-${size}`,
        label: `${color.label} / ${size}호`,
        price: color.price,
      })),
    ),
  },
  {
    // 2026-12-18 스톤헨지 공식몰 판매가: 40cm까지 648,000원, 41cm부터 1cm마다 +15,000원, 화이트골드 +15,000원 (35~60cm × 3색 78개 옵션과 대조, 전부 판매 중)
    // 최고가 60cm 화이트골드 963,000원 → 선물 총액 1,011,200원 → 3만 원 × 34조각 (2만 원이면 51조각)
    // 기본(로즈골드 35~40cm) 선물 총액 680,400원 → 3만 원 × 23조각 (마지막 조각 20,400원)
    // 제품 단독 사진은 로즈골드 1장뿐이라 모든 옵션이 같은 사진을 쓴다
    id: "c36",
    brand: "STONEHENGE",
    name: "스톤헨지 러브듀엣 14K 골드 목걸이 SA26D08U",
    price: 648_000,
    pieceUnit: 30_000,
    emoji: "📿",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "stonehenge.co.kr",
    url: "https://stonehenge.co.kr/product/detail.html?product_no=6847",
    imageUrl: "/images/curated/c36.jpg",
    options: [
      { key: "rose", label: "로즈골드", extra: 0 },
      { key: "yellow", label: "옐로우골드", extra: 0 },
      { key: "white", label: "화이트골드", extra: 15_000 },
    ].flatMap((color) =>
      Array.from({ length: 26 }, (_, i) => i + 35).map((cm) => ({
        id: `${color.key}-${cm}`,
        label: `${color.label} / ${cm}cm`,
        price: 648_000 + Math.max(0, cm - 40) * 15_000 + color.extra,
      })),
    ),
  },
  {
    // 2026-12-18 스톤헨지 공식몰 판매가: 40cm까지 618,000원, 41cm부터 1cm마다 +15,000원 (35~60cm × 2색 52개 옵션과 대조, 전부 판매 중, 화이트골드 없음)
    // 최고가 60cm 918,000원 → 선물 총액 963,900원 → 2만 원 × 49조각
    // 기본(35~40cm) 선물 총액 648,900원 → 2만 원 × 33조각 (마지막 조각 8,900원)
    id: "c37",
    brand: "STONEHENGE",
    name: "스톤헨지 에끌라 미니 14K 골드 목걸이 SA26A07P",
    price: 618_000,
    pieceUnit: 20_000,
    emoji: "📿",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "stonehenge.co.kr",
    url: "https://stonehenge.co.kr/product/detail.html?product_no=6585",
    imageUrl: "/images/curated/c37.jpg",
    options: [
      { key: "rose", label: "로즈골드" },
      { key: "yellow", label: "옐로우골드" },
    ].flatMap((color) =>
      Array.from({ length: 26 }, (_, i) => i + 35).map((cm) => ({
        id: `${color.key}-${cm}`,
        label: `${color.label} / ${cm}cm`,
        price: 618_000 + Math.max(0, cm - 40) * 15_000,
      })),
    ),
  },
  {
    // 2026-12-24 마뗑킴 공식몰 판매가 78,000원 (할인 없음, 판매 중). 색상 블랙·사이즈 FREE 하나뿐이라 옵션 없음
    // 선물 총액 81,900원 → 1만 원 × 9조각 (마지막 조각 1,900원)
    id: "c38",
    brand: "MATIN KIM",
    name: "마뗑킴 ENVELOPE FLAP WALLET IN BLACK",
    price: 78_000,
    pieceUnit: 10_000,
    emoji: "👛",
    bg: "#EEF0F2",
    category: "패션/잡화",
    mall: "matinkim.com",
    url: "https://matinkim.com/product/detail.html?product_no=9917&cate_no=167&display_group=1",
    imageUrl: "/images/curated/c38.jpg",
  },
  // @curation-bot:insert-above — 텔레그램 승인 리스너(scripts/telegram-curation-bot.mjs)가 새 상품을 이 줄 위에 넣는다. 지우거나 옮기지 말 것
];

/** 메인 카드 순서: 카드 가격(가장 낮은 옵션) 오름차순 */
export const CURATED_ITEMS: CuratedItem[] = [...ITEMS].sort((a, b) => curatedPriceRange(a).min - curatedPriceRange(b).min);

/** 카드 왼쪽 위 스티커 (BEST · HOT · PICK) */
export const CURATED_TAGS: Record<string, string> = Object.fromEntries(CURATED_ITEMS.flatMap((s) => (s.tag ? [[s.id, s.tag]] : [])));

/** 카드에 보일 가격: 옵션 중 가장 낮은 가격, 옵션 가격이 서로 다르면 "~"를 붙인다 */
export function curatedPriceRange(item: CuratedItem) {
  const prices = item.options?.length ? item.options.map((o) => o.price) : [item.price];
  const min = Math.min(...prices);
  return { min, varies: prices.some((p) => p !== min) };
}

/**
 * 위시리스트에 넣을 상품. 옵션이 있으면 고른 옵션(없으면 첫 번째)의 가격·사진·구매처·이름을 반영한다.
 * 옵션 칩은 개설 시트에서 이미 골랐으므로 결과 상품에는 options를 남기지 않는다
 */
export function curatedProduct(item: CuratedItem, optionId?: string): Product {
  const { tag: _tag, options, ...base } = item;
  const product: Product = { ...base, curated: true };
  const opt = options?.find((o) => o.id === optionId) ?? options?.[0];
  if (!opt) return product;
  return {
    ...product,
    id: `${item.id}-${opt.id}`,
    // 옵션 이름 속 괄호는 " · "로 풀어 이중 괄호를 피한다: "기본 (USB-C 충전 케이스)" → "애플 에어팟 5 (기본 · USB-C 충전 케이스)"
    name: `${item.name} (${opt.label.replace(/\s*\((.+)\)$/, " · $1")})`,
    price: opt.price,
    imageUrl: opt.imageUrl ?? item.imageUrl,
    url: opt.purchaseUrl ?? item.url,
    pieceUnit: opt.pieceUnit ?? item.pieceUnit,
  };
}

/** 선물 총액(수수료 5% 포함)과 조각 수 */
/** 큐레이션 조각 단가 후보. 1회 최대 선물 금액(lib/policy MAX_GIFT_AMOUNT 5만 원)을 넘으면 조각 선택이 막혀 5만 원이 상한 */
export const CURATED_PIECE_UNITS = [10_000, 20_000, 30_000, 50_000] as const;
export type CuratedPieceUnit = (typeof CURATED_PIECE_UNITS)[number];
const MAX_CURATED_PIECES = 50;

/**
 * 상품의 조각 단가: 가장 비싼 옵션의 선물 총액(수수료 5% 포함)도 50조각 안에 드는 가장 작은 단가.
 * 5만 원으로도 50조각을 넘으면 5만 원 (예: 아이패드 프로 13형 53조각, 2026-12-04 사용자 결정)
 */
export function curatedPieceUnit(maxPrice: number): CuratedPieceUnit {
  const goal = goalWithFee(maxPrice);
  return CURATED_PIECE_UNITS.find((u) => Math.ceil(goal / u) <= MAX_CURATED_PIECES) ?? CURATED_PIECE_UNITS[CURATED_PIECE_UNITS.length - 1];
}

export function curatedPieces(price: number, unit: number) {
  const goal = goalWithFee(price);
  return { goal, unit, total: pieceInfo(goal, 0, unit).total };
}

/** 공유 링크 복원용: 메인 카드의 모든 옵션 조합을 펼친 상품 목록 */
export const CURATED_PRODUCTS: Product[] = CURATED_ITEMS.flatMap((item) =>
  item.options?.length ? item.options.map((o) => curatedProduct(item, o.id)) : [curatedProduct(item)],
);
