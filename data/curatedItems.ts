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
 * - pieceUnit: 1조각 단가 (1만 원 또는 2만 원). 조각 수 = 선물 총액 ÷ 단가 (올림, 최대 50조각이 넘지 않게 단가를 고른다)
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
export type CuratedOption = { id: string; label: string; price: number; imageUrl?: string; purchaseUrl?: string };

/** 메인 카드 한 장. options가 없으면 예전처럼 단일 상품이다 */
export type CuratedItem = Omit<Product, "options" | "curated" | "category" | "mall"> & {
  mall: string;
  category: Exclude<CuratedCategory, "전체">;
  pieceUnit: 10_000 | 20_000;
  options?: CuratedOption[];
  /** 카드 왼쪽 위 스티커 (BEST · HOT · PICK) */
  tag?: string;
};

const AIRPODS = { brand: "APPLE", emoji: "🎧", bg: "#EEF0F2", category: "테크", mall: "Apple Store" } as const;

export const CURATED_ITEMS: CuratedItem[] = [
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
];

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
  };
}

/** 선물 총액(수수료 5% 포함)과 조각 수 */
export function curatedPieces(price: number, unit: number) {
  const goal = goalWithFee(price);
  return { goal, unit, total: pieceInfo(goal, 0, unit).total };
}

/** 공유 링크 복원용: 메인 카드의 모든 옵션 조합을 펼친 상품 목록 */
export const CURATED_PRODUCTS: Product[] = CURATED_ITEMS.flatMap((item) =>
  item.options?.length ? item.options.map((o) => curatedProduct(item, o.id)) : [curatedProduct(item)],
);
