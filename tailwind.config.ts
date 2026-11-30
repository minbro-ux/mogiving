import type { Config } from "tailwindcss";

/**
 * 모기빙 브랜드 토큰 (1020 취향 편집숍 무드)
 * canvas: 화면 배경 · ink: 메인 텍스트·핵심 CTA · lime: 시그니처 포인트(글자는 ink) · coral: D-Day·마감 임박 보조 포인트 · line: 1px 테두리
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F8F9FA",
        surface: "#FFFFFF",
        ink: "#111111",
        line: "#EAECEF",
        lime: { DEFAULT: "#C8FF00", soft: "#F1FFC2" },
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
