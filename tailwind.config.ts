import type { Config } from "tailwindcss";

/**
 * 모기빙 브랜드 토큰 (1020 취향 편집숍 무드)
 * canvas: 화면 배경 · ink: 메인 텍스트·핵심 CTA · point: 시그니처 포인트(캔들 옐로우, 위 글자 색은 on-point로 자동 결정) · coral: D-Day·마감 임박 보조 포인트 · line: 1px 테두리
 */
/** 시그니처 포인트 컬러. 이 값만 바꾸면 버튼·탭·뱃지·조각·스탬프가 함께 바뀐다 */
const POINT = "#FFD600";
const POINT_SOFT = "#FFF6C2";

/** WCAG 상대 휘도 */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** 배경 위에서 대비가 더 큰 글자색 (#111111 또는 #FFFFFF) */
function readableOn(bg: string, dark = "#111111", light = "#FFFFFF") {
  const L = luminance(bg);
  const contrast = (fg: string) => {
    const F = luminance(fg);
    return (Math.max(L, F) + 0.05) / (Math.min(L, F) + 0.05);
  };
  return contrast(dark) >= contrast(light) ? dark : light;
}

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F8F9FA",
        surface: "#FFFFFF",
        ink: "#111111",
        line: "#EAECEF",
        point: { DEFAULT: POINT, soft: POINT_SOFT },
        "on-point": readableOn(POINT),
        coral: { DEFAULT: "#FF4D37", soft: "#FFECE9" },
        // 중립 그레이 (푸른 기가 없는 에디토리얼 톤)
        grey: {
          50: "#F8F9FA",
          100: "#F1F3F5",
          200: "#EAECEF",
          300: "#D5D8DC",
          400: "#ADB1B7",
          500: "#868A90",
          600: "#5F6368",
          700: "#3F4246",
          800: "#26282B",
          900: "#111111",
        },
      },
      fontFamily: {
        sans: [
          "Pretendard Variable",
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "system-ui",
          "Apple SD Gothic Neo",
          "sans-serif",
        ],
        // 굵은 영문·숫자 타이포 (WISHLIST, PIECE, D-DAY, 달성률)
        display: ["Archivo", "Pretendard Variable", "Pretendard", "system-ui", "sans-serif"],
      },
      borderColor: { DEFAULT: "#EAECEF" },
      keyframes: {
        "sheet-up": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "toast-in": {
          from: { opacity: "0", transform: "translate(-50%, 12px)" },
          to: { opacity: "1", transform: "translate(-50%, 0)" },
        },
        pop: {
          "0%": { transform: "scale(0.6)", opacity: "0" },
          "60%": { transform: "scale(1.08)", opacity: "1" },
          "100%": { transform: "scale(1)" },
        },
        stamp: {
          "0%": { transform: "scale(1.6) rotate(-12deg)", opacity: "0" },
          "70%": { transform: "scale(0.92) rotate(-6deg)", opacity: "1" },
          "100%": { transform: "scale(1) rotate(-6deg)" },
        },
      },
      animation: {
        "sheet-up": "sheet-up 0.32s cubic-bezier(0.32, 0.72, 0, 1)",
        "fade-in": "fade-in 0.2s ease-out",
        "toast-in": "toast-in 0.25s ease-out",
        pop: "pop 0.45s ease-out",
        stamp: "stamp 0.4s ease-out both",
      },
    },
  },
  plugins: [],
};

export default config;
