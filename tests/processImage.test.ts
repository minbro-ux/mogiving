import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 큐레이션 봇이 직접 올린 사진을 저장할 때 쓰는 scripts/curation/process_image.py (Python + Pillow 필요, 없으면 건너뜀)
const PYTHON = process.env.PYTHON || "python";
const SCRIPT = join(process.cwd(), "scripts", "curation", "process_image.py");
const hasPillow = spawnSync(PYTHON, ["-c", "import PIL"], { encoding: "utf8" }).status === 0;

/** Python으로 시험 사진을 만들고 process_image.py를 돌린 뒤 결과 크기·모서리 색·내용 영역을 돌려준다 */
function run(draw: string, ext = "jpg") {
  const dir = mkdtempSync(join(tmpdir(), "mogiving-img-"));
  try {
    const src = join(dir, `in.${ext}`);
    const out = join(dir, "out.jpg");
    const make = spawnSync(PYTHON, ["-c", `from PIL import Image, ImageDraw\n${draw}\nim.save(r"${src}")`], { encoding: "utf8" });
    assert.equal(make.status, 0, make.stderr);
    const r = spawnSync(PYTHON, ["-I", SCRIPT, src, out], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const info = spawnSync(
      PYTHON,
      ["-c", `import json\nfrom PIL import Image\nim = Image.open(r"${out}").convert("RGB")\nbg = im.getpixel((2, 2))\nbox = im.convert("L").point(lambda v: 255 if abs(v - sum(bg) // 3) > 20 else 0).getbbox()\nprint(json.dumps({"size": im.size, "corner": bg, "box": box}))`],
      { encoding: "utf8" },
    );
    assert.equal(info.status, 0, info.stderr);
    return JSON.parse(info.stdout) as { size: [number, number]; corner: [number, number, number]; box: [number, number, number, number] };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const centered = (box: [number, number, number, number]) => {
  const cx = (box[0] + box[2]) / 2;
  const cy = (box[1] + box[3]) / 2;
  return Math.abs(cx - 400) <= 8 && Math.abs(cy - 400) <= 8;
};

test("세로형 연회색 배경(c25 같은 사진) → 흰 배경 800x800, 상품 가운데", { skip: !hasPillow }, () => {
  const r = run(`im = Image.new("RGB", (1108, 1280), (246, 246, 246))\nImageDraw.Draw(im).rectangle((230, 561, 876, 1110), fill=(20, 20, 20))`);
  assert.deepEqual(r.size, [800, 800]);
  assert.deepEqual(r.corner, [255, 255, 255]);
  assert.ok(centered(r.box), `상품이 가운데가 아님: ${r.box}`);
  assert.ok(r.box[2] - r.box[0] >= 660, "상품이 680px 폭에 맞춰지지 않음");
});

test("가로형 사진도 정사각형 가운데", { skip: !hasPillow }, () => {
  const r = run(`im = Image.new("RGB", (1600, 900), (245, 245, 247))\nImageDraw.Draw(im).rectangle((600, 250, 1000, 700), fill=(40, 60, 160))`);
  assert.deepEqual(r.size, [800, 800]);
  assert.deepEqual(r.corner, [255, 255, 255]);
  assert.ok(centered(r.box));
});

test("어두운 단색 배경은 남는 칸을 같은 색으로 채운다 (좁은 직사각형이 보이지 않게)", { skip: !hasPillow }, () => {
  const r = run(`im = Image.new("RGB", (900, 1400), (90, 90, 90))\nImageDraw.Draw(im).ellipse((200, 400, 700, 1000), fill=(230, 200, 40))`);
  assert.deepEqual(r.size, [800, 800]);
  assert.ok(r.corner.every((v) => Math.abs(v - 90) <= 3), `모서리 ${r.corner}`);
});

test("투명 PNG는 흰 배경", { skip: !hasPillow }, () => {
  const r = run(`im = Image.new("RGBA", (700, 1000), (0, 0, 0, 0))\nImageDraw.Draw(im).rectangle((150, 200, 550, 800), fill=(200, 30, 30, 255))`, "png");
  assert.deepEqual(r.size, [800, 800]);
  assert.deepEqual(r.corner, [255, 255, 255]);
  assert.ok(centered(r.box));
});
