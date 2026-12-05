"""
큐레이션 사진 정리 (텔레그램 승인 리스너가 호출): python -I process_image.py <입력> <출력.jpg> [x y w h]
- x y w h(0~1 비율)를 주면 스크린샷에서 그 상품 사진 영역을 먼저 정사각형으로 잘라낸다 (모자라는 쪽은 흰색으로 채움)
- 투명 배경은 흰색으로 채우고, 가장자리와 같은 밝은 배경(흰색·#F5F5F7 회색 띠 등)을 걷어 상품 부분만 자른다
- 밝은 회색 배경은 흰색으로 올려(레벨) 카드의 mix-blend-multiply에서 경계가 생기지 않게 한다
- 800x800 캔버스 가운데에 680px 안으로 맞춰 JPEG로 저장한다. 캔버스는 흰색이고, 배경이 밝지 않은데 네 모서리가 같은 색이면
  그 색으로 채운다 (세로·가로 사진이 정사각 카드 안에서 좁은 직사각형으로 보이지 않게)
Pillow가 없거나 실패하면 종료 코드 1 (리스너는 원본을 그대로 쓴다)
"""
import sys

from PIL import Image, ImageChops


def square_crop(im: Image.Image, box: list) -> Image.Image:
    """비율 상자 → 4% 여백을 둔 정사각형 영역. 이미지 밖으로 나가는 부분은 흰색"""
    w, h = im.size
    x, y, bw, bh = box
    cx, cy = (x + bw / 2) * w, (y + bh / 2) * h
    side = max(bw * w, bh * h) * 1.08
    left, top = round(cx - side / 2), round(cy - side / 2)
    side = max(1, round(side))
    canvas = Image.new("RGB", (side, side), "white")
    region = im.crop((max(0, left), max(0, top), min(w, left + side), min(h, top + side)))
    canvas.paste(region, (max(0, -left), max(0, -top)))
    return canvas


def main(src: str, dst: str, box=None) -> None:
    im = Image.open(src)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    im = im.convert("RGB")
    if box:
        im = square_crop(im, box)

    # 네 모서리 중 가장 밝은 색을 배경으로 본다 (밝지 않으면 사진 전체를 쓴다)
    w, h = im.size
    corners = [im.getpixel((1, 1)), im.getpixel((w - 2, 1)), im.getpixel((1, h - 2)), im.getpixel((w - 2, h - 2))]
    bg_color = max(corners, key=sum)
    level = min(bg_color)
    fill = (255, 255, 255)
    if level >= 230:
        # 배경과 흰색 모두에서 충분히 다른 픽셀만 상품으로 본다
        diff_bg = ImageChops.difference(im, Image.new("RGB", im.size, bg_color)).convert("L").point(lambda v: 255 if v > 10 else 0)
        diff_white = ImageChops.difference(im, Image.new("RGB", im.size, (255, 255, 255))).convert("L").point(lambda v: 255 if v > 10 else 0)
        box = ImageChops.multiply(diff_bg, diff_white).getbbox()
        if box:
            im = im.crop(box)
        if level < 255:
            im = im.point(lambda v: min(255, round(v * 255 / level)))
    elif max(max(abs(a - b) for a, b in zip(c, bg_color)) for c in corners) <= 12:
        # 어두운 단색 배경: 걷어낼 수 없으니 남는 칸을 같은 색으로 채운다
        fill = tuple(round(sum(c[i] for c in corners) / 4) for i in range(3))

    w, h = im.size
    scale = min(680 / w, 680 / h)
    im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    out = Image.new("RGB", (800, 800), fill)
    out.paste(im, ((800 - im.width) // 2, (800 - im.height) // 2))
    out.save(dst, "JPEG", quality=90)


if __name__ == "__main__":
    try:
        box = [float(v) for v in sys.argv[3:7]] if len(sys.argv) >= 7 else None
        main(sys.argv[1], sys.argv[2], box)
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 리스너가 원본으로 대신한다
        print(f"process_image 실패: {e}", file=sys.stderr)
        sys.exit(1)
