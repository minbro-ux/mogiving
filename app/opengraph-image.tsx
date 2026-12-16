import { ImageResponse } from "next/og";

export const runtime = "edge";

/** 모기빙 기본 공유 썸네일 (상품 이미지가 없을 때 사용). 색은 tailwind.config.ts의 ink·point와 맞춘다 */
export const alt = "갖고 싶은 거, 친구들이 한 조각씩. 모기빙";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#111111";
const POINT = "#FFD600";
const FILLED = 7;

/**
 * 아래 문구에 쓰인 글자만 담은 글꼴 파일(Pretendard ExtraBold·Archivo Black, 둘 다 OFL).
 * 문구를 바꾸면 새 글자가 빠지므로 글꼴 파일도 다시 만들어야 한다.
 * 다른 페이지도 메타데이터 때문에 이 파일을 불러오므로, 글꼴은 그림을 만들 때만 읽는다 (밖에서 읽으면 그 페이지들에서 오류가 난다)
 */
const loadPretendard = () => fetch(new URL("./_og/og-pretendard.otf", import.meta.url)).then((r) => r.arrayBuffer());
const loadArchivo = () => fetch(new URL("./_og/og-archivo.ttf", import.meta.url)).then((r) => r.arrayBuffer());

export default async function OpengraphImage() {
  const [pretendardData, archivoData] = await Promise.all([loadPretendard(), loadArchivo()]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 88px", background: INK, fontFamily: "Pretendard" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", fontFamily: "Archivo" }}>
            <div style={{ fontSize: 46, letterSpacing: -2, color: "#FFFFFF" }}>mogiving</div>
            <div style={{ display: "flex", marginLeft: 16, padding: "7px 18px", borderRadius: 999, background: POINT, color: INK, fontSize: 21, letterSpacing: 1.5 }}>WISHLIST</div>
          </div>
          <div style={{ marginTop: 44, fontSize: 92, lineHeight: 1.22, letterSpacing: -4, color: "#FFFFFF" }}>갖고 싶은 거,</div>
          <div style={{ display: "flex", fontSize: 92, lineHeight: 1.22, letterSpacing: -4, color: "#FFFFFF" }}>
            <div style={{ marginRight: 24 }}>친구들이</div>
            <div style={{ color: POINT }}>한 조각씩.</div>
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", width: 312, gap: 12 }}>
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} style={{ width: 96, height: 96, borderRadius: 24, background: i < FILLED ? POINT : "#333333" }} />
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Pretendard", data: pretendardData, weight: 800, style: "normal" },
        { name: "Archivo", data: archivoData, weight: 900, style: "normal" },
      ],
    },
  );
}
