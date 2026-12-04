import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { CURATED_ITEMS, CURATED_PRODUCTS, curatedPieces, curatedPriceRange, curatedProduct } from "@/data/curatedItems";
import { PRODUCTS } from "@/lib/mock";

describe("큐레이션 옵션 상품", () => {
  it("모든 옵션이 50조각 이내", () => {
    for (const item of CURATED_ITEMS)
      for (const o of item.options ?? []) assert.ok(curatedPieces(o.price, curatedProduct(item, o.id).pieceUnit!).total <= 50, `${item.id}-${o.id}`);
  });

  it("조각 단가는 꼭 필요할 때만 1회 최대 금액(5만 원)을 넘는다", () => {
    for (const item of CURATED_ITEMS)
      for (const o of item.options ?? []) {
        const unit = curatedProduct(item, o.id).pieceUnit!;
        if (unit > 50_000) assert.ok(curatedPieces(o.price, 50_000).total > 50, `${item.id}-${o.id}`);
      }
  });

  it("선물 총액은 수수료 5%를 더해 100원 단위 올림", () => {
    assert.deepEqual(curatedPieces(199_000, 10_000), { goal: 209_000, unit: 10_000, total: 21 });
    assert.deepEqual(curatedPieces(2_499_000, 100_000), { goal: 2_624_000, unit: 100_000, total: 27 });
  });

  it("옵션을 고르면 가격·이름·사진이 바뀌고, 공유 링크용 id로 다시 찾을 수 있다", () => {
    const pro = CURATED_ITEMS.find((i) => i.id === "c21")!;
    const p = curatedProduct(pro, "13-256-silver");
    assert.equal(p.id, "c21-13-256-silver");
    assert.equal(p.name, "애플 아이패드 프로 (13형 · 256GB · 실버)");
    assert.equal(p.price, 2_499_000);
    assert.equal(p.imageUrl, "/images/curated/c21-13-silver.jpg");
    assert.equal(p.pieceUnit, 100_000);
    assert.equal(curatedProduct(pro, "11-512-silver").pieceUnit, 50_000);
    assert.equal(curatedProduct(pro).id, "c21-11-256-spaceblack");
    assert.ok(PRODUCTS.some((x) => x.id === p.id));
  });

  it("id가 겹치지 않고 사진 파일이 있다", () => {
    const ids = PRODUCTS.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const p of CURATED_PRODUCTS) assert.ok(p.imageUrl && existsSync(path.join("public", p.imageUrl)), p.id);
  });

  it("카드는 가격 오름차순", () => {
    const mins = CURATED_ITEMS.map((i) => curatedPriceRange(i).min);
    assert.deepEqual(mins, [...mins].sort((a, b) => a - b));
  });
});
