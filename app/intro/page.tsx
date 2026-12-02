import type { Metadata } from "next";
import { DEFAULT_OG_IMAGE, SITE_NAME } from "@/lib/site";
import { IntroLanding } from "./IntroLanding";

const TITLE = "갖고 싶은 거, 친구들이 한 조각씩 | 모기빙";
const DESCRIPTION = "10초 만에 위시리스트 만들고 링크만 공유하면, 친구들이 한 조각씩 채워 줘요. 애매한 선물 여러 개 대신 진짜 갖고 싶던 선물 하나, 모기빙.";
/** openGraph를 페이지에서 지정하면 상위(layout)의 값이 통째로 대체되므로 썸네일·사이트명을 다시 넣어 준다 */
const IMAGE = { url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: TITLE };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/intro", siteName: SITE_NAME, type: "website", locale: "ko_KR", images: [IMAGE] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
};

export default function IntroPage() {
  return <IntroLanding />;
}
