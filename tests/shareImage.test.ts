import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CURATED_ITEMS, curatedProduct } from "@/data/curatedItems";
import { createFunding } from "@/lib/mock";
import { shareImage, toSharePayload } from "@/lib/share";
import type { Product } from "@/lib/types";

const payload = (p: Product) => toSharePayload(createFunding(p, { ownerName: "예진" }));
const item = (id: string) => CURATED_ITEMS.find((i) => i.id === id)!;

describe("공유 미리보기 사진", () => {
  it("큐레이션 상품은 가로형 미리보기 주소를 쓴다", () => {
    assert.deepEqual(shareImage(payload(curatedProduct(item("c38")))), { url: "/api/og/c38?v=c38", width: 1200, height: 630 });
  });

  it("옵션을 고르면 그 옵션의 사진을 쓴다", () => {
    assert.deepEqual(shareImage(payload(curatedProduct(item("c20"), "red"))), { url: "/api/og/c20-red?v=c20-red", width: 1200, height: 630 });
  });

  it("직접 등록한 상품은 공개 주소를 쓰고, 기기 안 사진이면 비운다", () => {
    const base: Product = { ...curatedProduct(item("c38")), id: "link-1" };
    assert.deepEqual(shareImage(payload({ ...base, imageUrl: "https://example.com/a.jpg" })), { url: "https://example.com/a.jpg" });
    assert.equal(shareImage(payload({ ...base, imageUrl: "blob:x" })), undefined);
  });
});
