"""
큐레이션 사진 정리 (텔레그램 승인 리스너가 호출): python -I process_image.py <입력> <출력.jpg>
- 투명 배경은 흰색으로 채우고, 가장자리와 같은 밝은 배경(흰색·#F5F5F7 회색 띠 등)을 걷어 상품 부분만 자른다
- 밝은 회색 배경은 흰색으로 올려(레벨) 카드의 mix-blend-multiply에서 경계가 생기지 않게 한다
- 800x800 흰 캔버스 가운데에 680px 안으로 맞춰 JPEG로 저장한다
Pillow가 없거나 실패하면 종료 코드 1 (리스너는 원본을 그대로 쓴다)
"""
import sys

from PIL import Image, ImageChops


def main(src: str, dst: str) -> None:
    im = Image.open(src)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    im = im.convert("RGB")

    # 네 모서리 중 가장 밝은 색을 배경으로 본다 (밝지 않으면 사진 전체를 쓴다)
    w, h = im.size
    corners = [im.getpixel((1, 1)), im.getpixel((w - 2, 1)), im.getpixel((1, h - 2)), im.getpixel((w - 2, h - 2))]
    bg_color = max(corners, key=sum)
    level = min(bg_color)
    if level >= 230:
        # 배경과 흰색 모두에서 충분히 다른 픽셀만 상품으로 본다
        diff_bg = ImageChops.difference(im, Image.new("RGB", im.size, bg_color)).convert("L").point(lambda v: 255 if v > 10 else 0)
        diff_white = ImageChops.difference(im, Image.new("RGB", im.size, (255, 255, 255))).convert("L").point(lambda v: 255 if v > 10 else 0)
        box = ImageChops.multiply(diff_bg, diff_white).getbbox()
        if box:
            im = im.crop(box)
        if level < 255:
            im = im.point(lambda v: min(255, round(v * 255 / level)))

    w, h = im.size
    scale = min(680 / w, 680 / h)
    im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    out = Image.new("RGB", (800, 800), "white")
    out.paste(im, ((800 - im.width) // 2, (800 - im.height) // 2))
    out.save(dst, "JPEG", quality=90)


if __name__ == "__main__":
    try:
        main(sys.argv[1], sys.argv[2])
    except Exception as e:  # noqa: BLE001 — 어떤 실패든 리스너가 원본으로 대신한다
        print(f"process_image 실패: {e}", file=sys.stderr)
        sys.exit(1)
