import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import { PRODUCTS } from "@/lib/mock";
import { DEFAULT_OG_IMAGE } from "@/lib/site";

export const runtime = "edge";

const SIZE = { width: 1200, height: 630 };

/**
 * GET /api/og/[상품 id] : 큐레이션 상품의 가로형(1200x630) 공유 미리보기.
 * 정사각 상품 사진을 자르지 않고 흰 바탕 가운데에 놓는다 (큐레이션 사진은 흰 배경이라 경계가 보이지 않는다).
 * 사이트 안 사진(/images/…)만 다루고, 모르는 상품이거나 사진을 못 읽으면 기본 썸네일로 보낸다
 */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const fallback = () => NextResponse.redirect(new URL(DEFAULT_OG_IMAGE, req.url), 302);
  const path = PRODUCTS.find((p) => p.id === params.id)?.imageUrl;
  if (!path?.startsWith("/images/")) return fallback();
  try {
    const res = await fetch(new URL(path, req.url));
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) return fallback();
    const photo = await res.arrayBuffer();
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFFFF" }}>
          {/* satori는 src로 ArrayBuffer를 받는다 */}
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
          <img src={photo as unknown as string} width={SIZE.height} height={SIZE.height} style={{ objectFit: "contain" }} />
        </div>
      ),
      { ...SIZE, headers: { "Cache-Control": "public, max-age=86400, s-maxage=86400" } },
    );
  } catch (e) {
    console.error("[api/og] 미리보기 생성 실패", { id: params.id, error: e instanceof Error ? e.message : String(e) });
    return fallback();
  }
}
