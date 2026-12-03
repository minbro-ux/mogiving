import type { Product } from "@/lib/types";

/**
 * 1020·대학생 타깃 '원클릭 큐레이션'.
 * 상품을 고르고 이름·날짜만 넣으면 10초 만에 위시리스트 링크가 만들어진다 (components/ShopScreen.tsx).
 *
 * - price: 선물 가격(원가). 선물 총액은 여기에 플랫폼 수수료 5%를 더한 금액이다 (lib/fee.ts goalWithFee)
 * - pieceUnit: 1조각 단가 (1만 원 또는 2만 원). 조각 수 = 선물 총액 ÷ 단가 (올림)
 * - url: 운영자가 실물을 발주할 때 여는 구매처 (관리자 화면 '상품 구매하러 가기')
 * - imageUrl: 공식몰 대표 사진을 public/images/curated/<id>.jpg로 저장해 연결한다 (흰 배경으로 정리, 외부 CDN 핫링크 금지).
 *   사진이 없거나 불러오지 못하면 이모지 썸네일(bg 배경)로 보인다
 */

export const CURATED_CATEGORIES = ["전체", "테크", "향수/뷰티", "패션/잡화", "리빙/취향"] as const;
export type CuratedCategory = (typeof CURATED_CATEGORIES)[number];

type CuratedSeed = Omit<Product, "curated" | "mall"> & { mall?: string; category: Exclude<CuratedCategory, "전체">; pieceUnit: 10_000 | 20_000; tag?: string };

const SEEDS: CuratedSeed[] = [
  /* ---------------------------------- 테크 ---------------------------------- */
  // 에어팟 4(c01)를 2026-12-03 에어팟 5로 교체. c01은 기존 공유 링크 복원용으로 lib/mock.ts LEGACY_PRODUCTS에 남겨 두었다
  {
    id: "c16",
    brand: "Apple",
    name: "애플 에어팟 5 (USB-C 충전 케이스)",
    price: 199_000, // 선물 총액 209,000원 → 1만 원 × 21조각
    pieceUnit: 10_000,
    emoji: "🎧",
    bg: "#EEF0F2",
    category: "테크",
    mall: "Apple Store",
    url: "https://www.apple.com/kr/shop/buy-airpods/airpods-5",
    imageUrl: "/images/curated/c16.jpg",
    tag: "BEST",
  },
  {
    id: "c17",
    brand: "Apple",
    name: "애플 에어팟 5 (무선 충전 케이스)",
    price: 229_000, // 선물 총액 240,500원 → 1만 원 × 25조각 (마지막 조각 500원)
    pieceUnit: 10_000,
    emoji: "🎧",
    bg: "#EEF0F2",
    category: "테크",
    mall: "Apple Store",
    url: "https://www.apple.com/kr/shop/buy-airpods/airpods-5",
    imageUrl: "/images/curated/c17.jpg",
  },
  {
    id: "c02",
    brand: "Apple",
    name: "애플 에어팟 프로 2",
    price: 349_000,
    pieceUnit: 10_000,
    emoji: "🎧",
    bg: "#F1F1EC",
    category: "테크",
    mall: "Apple Store",
    url: "https://www.apple.com/kr/airpods/",
    imageUrl: "/images/curated/c02.jpg",
  },
  {
    id: "c03",
    brand: "SONY",
    name: "소니 WH-1000XM5 무선 노이즈 캔슬링 헤드폰",
    price: 449_000,
    pieceUnit: 20_000,
    emoji: "🎧",
    bg: "#ECEBE8",
    category: "테크",
    mall: "Sony Store",
    url: "https://www.sony.co.kr/",
    options: ["블랙", "플래티넘 실버", "미드나잇 블루"],
  },
  {
    id: "c04",
    brand: "Apple",
    name: "애플워치 SE 2세대 (GPS)",
    price: 329_000,
    pieceUnit: 10_000,
    emoji: "⌚",
    bg: "#EEF1F4",
    category: "테크",
    mall: "Apple Store",
    url: "https://www.apple.com/kr/shop/buy-watch/apple-watch-se",
    imageUrl: "/images/curated/c04.jpg",
    options: ["40mm 미드나이트", "40mm 스타라이트", "44mm 미드나이트", "44mm 스타라이트"],
  },
  {
    id: "c05",
    brand: "Logitech",
    name: "로지텍 MX Master 3S 무선 마우스",
    price: 150_000,
    pieceUnit: 10_000,
    emoji: "🖱️",
    bg: "#EDEEF0",
    category: "테크",
    mall: "Logitech",
    url: "https://www.logitech.com/ko-kr/products/mice/mx-master-3s.html",
    imageUrl: "/images/curated/c05.jpg",
    options: ["그래파이트", "페일 그레이"],
  },

  /* -------------------------------- 향수/뷰티 -------------------------------- */
  {
    id: "c06",
    brand: "TAMBURINS",
    name: "탬버린즈 퍼퓸",
    price: 149_000,
    pieceUnit: 10_000,
    emoji: "🌿",
    bg: "#F3EFE9",
    category: "향수/뷰티",
    mall: "탬버린즈 공식몰",
    url: "https://www.tamburins.com/",
    imageUrl: "/images/curated/c06.jpg",
    options: ["카모", "이브닝글로우"],
    tag: "HOT",
  },
  {
    id: "c07",
    brand: "diptyque",
    name: "딥티크 오 드 퍼퓸 플레르 드 뽀",
    price: 279_000,
    pieceUnit: 10_000,
    emoji: "🌸",
    bg: "#F4F0EA",
    category: "향수/뷰티",
    mall: "diptyque",
    url: "https://www.diptyqueparis.com/",
  },
  {
    id: "c08",
    brand: "LE LABO",
    name: "르라보 상탈 33 오 드 퍼퓸 50ml",
    price: 310_000,
    pieceUnit: 10_000,
    emoji: "🧴",
    bg: "#EFEDE8",
    category: "향수/뷰티",
    mall: "LE LABO",
    url: "https://www.lelabofragrances.co.kr/",
  },
  {
    id: "c09",
    brand: "DIOR BEAUTY",
    name: "디올 뷰티 기프트 세트",
    price: 130_000,
    pieceUnit: 10_000,
    emoji: "💄",
    bg: "#F6EEEF",
    category: "향수/뷰티",
    mall: "DIOR",
    url: "https://www.dior.com/ko_kr/beauty",
  },

  /* -------------------------------- 패션/잡화 -------------------------------- */
  {
    id: "c10",
    brand: "GENTLE MONSTER",
    name: "젠틀몬스터 선글라스",
    price: 289_000,
    pieceUnit: 10_000,
    emoji: "🕶️",
    bg: "#EDEDED",
    category: "패션/잡화",
    mall: "GENTLE MONSTER",
    url: "https://www.gentlemonster.com/kr/",
    tag: "PICK",
  },
  {
    id: "c11",
    brand: "STÜSSY",
    name: "스투시 베이직 로고 후드티",
    price: 240_000,
    pieceUnit: 10_000,
    emoji: "🧥",
    bg: "#EEEEEA",
    category: "패션/잡화",
    mall: "STÜSSY",
    url: "https://kr.stussy.com/",
    imageUrl: "/images/curated/c11.jpg",
    options: ["블랙 / S", "블랙 / M", "블랙 / L", "블랙 / XL", "애쉬 헤더 / S", "애쉬 헤더 / M", "애쉬 헤더 / L", "애쉬 헤더 / XL"],
  },
  {
    id: "c12",
    brand: "SALOMON",
    name: "살로몬 XT-6 스니커즈",
    price: 260_000,
    pieceUnit: 10_000,
    emoji: "👟",
    bg: "#ECEEEC",
    category: "패션/잡화",
    mall: "SALOMON",
    url: "https://salomon.co.kr/",
    imageUrl: "/images/curated/c12.jpg",
    options: ["230", "235", "240", "245", "250", "255", "260", "265", "270", "275", "280", "285", "290"],
  },
  {
    id: "c13",
    brand: "Matin Kim / A.P.C.",
    name: "마뗑킴 / 아페쎄 카드지갑",
    price: 180_000,
    pieceUnit: 10_000,
    emoji: "💳",
    bg: "#F1EEEA",
    category: "패션/잡화",
    mall: "브랜드 공식몰",
    url: "https://www.musinsa.com/",
    imageUrl: "/images/curated/c13.jpg",
    options: ["마뗑킴 카드지갑", "아페쎄 카드지갑"],
  },

  /* -------------------------------- 리빙/취향 -------------------------------- */
  {
    id: "c14",
    brand: "Marshall",
    name: "마샬 엠버튼 2 블루투스 스피커",
    price: 269_000,
    pieceUnit: 10_000,
    emoji: "🔊",
    bg: "#EDEBE7",
    category: "리빙/취향",
    mall: "Marshall",
    url: "https://www.marshall.com/kr/ko/",
    imageUrl: "/images/curated/c14.jpg",
    options: ["블랙 앤 브라스", "크림"],
  },
  {
    id: "c15",
    brand: "Kodak / instax",
    name: "코닥 미니샷 / 인스탁스 즉석카메라",
    price: 190_000,
    pieceUnit: 10_000,
    emoji: "📸",
    bg: "#F2EFEA",
    category: "리빙/취향",
    mall: "브랜드 공식몰",
    url: "https://www.instax.co.kr/",
    imageUrl: "/images/curated/c15.jpg",
    options: ["코닥 미니샷", "인스탁스"],
  },
];

/** 큐레이션 카드 왼쪽 위 스티커 (BEST · HOT · PICK) */
export const CURATED_TAGS: Record<string, string> = Object.fromEntries(SEEDS.flatMap((s) => (s.tag ? [[s.id, s.tag]] : [])));

export const CURATED_ITEMS: Product[] = SEEDS.map(({ tag: _tag, mall, ...p }) => ({ ...p, mall: mall ?? p.brand, curated: true }));
