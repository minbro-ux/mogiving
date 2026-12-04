"use client";

import { useEffect, useState } from "react";

/**
 * 지금 시각. 서버 렌더와 첫 클라이언트 렌더에서는 null이고, 화면이 뜬 뒤부터 값이 생기며 주기적으로 갱신된다.
 * 남은 기간·"N분 전"처럼 시각에 따라 바뀌는 글자를 서버(렌더 시점)와 브라우저(하이드레이션 시점)가
 * 서로 다르게 그려 React 하이드레이션 오류(#418·#423·#425)가 나는 것을 막는다
 */
export function useNow(intervalMs = 60_000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
