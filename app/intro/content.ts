/**
 * /intro 외부 홍보용 랜딩 페이지의 교체 가능한 문구 모음.
 * - 카피 규칙: '펀딩', '후원', '기부', '지분'은 쓰지 않는다. '선물 모으기', '위시리스트', '조각'으로 표현한다.
 * - 수수료는 기프티콘 전환 안내와 첫 화면의 선착순 무료 안내(FreeFeeNotice)에서만 짧게 알린다 (상세는 이용약관 제8조). 받는 방법은 GiftNotice(GOOD TO KNOW)와 같은 문장을 쓴다.
 * - 금액·나이 기준은 lib/policy 값을 그대로 쓴다.
 * - STORIES는 실제 후기가 쌓이면 이 배열만 바꾸면 된다. 실제 후기가 아니면 isExample: true로 두어 화면에 '예시'로 표시한다.
 */

import { MAX_GIFT_AMOUNT, MIN_AMOUNT } from "@/lib/policy";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 모든 시작하기 버튼은 메인(위시리스트 만들기)으로 보낸다 */
export const CTA_HREF = "/";

/** GOOD TO KNOW와 같은 받는 방법 안내 */
export const DELIVERY_RULES = [
  { label: "100% 모이면", text: "선물이 받는 사람에게 배송돼요." },
  { label: "기간 안에 다 못 모이면", text: "받는 사람이 나머지를 보태 받거나, 모인 금액에서 수수료를 뺀 만큼 기프티콘(모바일 교환권)으로 전환해 받을 수 있어요." },
] as const;

export type Story = {
  tag: string;
  emoji: string;
  title: string;
  body: string;
  who: string;
  /** true면 '예시' 뱃지를 붙인다 (실제 후기로 교체하면 false) */
  isExample: boolean;
};

export const STORIES: Story[] = [
  {
    tag: "#생일선물",
    emoji: "🎧",
    title: "반 단톡이랑 동아리 단톡에 링크 하나 올렸는데 에어팟 4가 완성됐어요",
    body: "서로 모르는 친구들이 한 조각씩 채워 줘서, 기프티콘 열 장 대신 진짜 매일 쓰는 선물이 생겼어요.",
    who: "고2 예진님",
    isExample: true,
  },
  {
    tag: "#졸업·합격",
    emoji: "⌚",
    title: "합격 축하로 학원 친구들이랑 가족이 애플워치를 채워 줬어요",
    body: "다들 할 수 있는 만큼만 보태 줘서 저도 덜 미안했어요.",
    who: "새내기 민준님",
    isExample: true,
  },
  {
    tag: "#기념일",
    emoji: "🧸",
    title: "100일 기념으로 친구들이 롤링페이퍼까지 같이 채워 줬어요",
    body: "선물이랑 축하 메시지가 한곳에 모여서 두고두고 다시 보게 돼요.",
    who: "대학생 하은님",
    isExample: true,
  },
];

export const TAGS = ["#생일선물", "#졸업·합격", "#기념일", "#그냥_갖고싶어"];

/** FAQ 답변. 각 배열 항목이 한 문단이 되며, 첫 문단은 굵게 강조된다 */
export const FAQS: { q: string; a: string[] }[] = [
  {
    q: "기간 안에 다 못 모이면 어떻게 되나요?",
    a: [
      `${DELIVERY_RULES[1].label} ${DELIVERY_RULES[1].text}`,
      `${DELIVERY_RULES[0].label} ${DELIVERY_RULES[0].text}`,
    ],
  },
  {
    q: "친구는 어떻게 선물을 보태요?",
    a: [
      "앱 설치나 회원가입 없이 링크만 열면 돼요.",
      "원하는 조각과 축하 메시지를 남기면 입금 코드가 나와요. 안내된 계좌로 송금할 때 '받는 분 통장 표시'에 입금 코드를 넣으면, 입금이 확인된 뒤 조각에 반영돼요.",
    ],
  },
  {
    q: "한 번에 얼마까지 보낼 수 있나요?",
    a: [
      `한 번에 ${won(MIN_AMOUNT)}부터 최대 ${won(MAX_GIFT_AMOUNT)}까지 보낼 수 있어요.`,
      "누가 얼마를 보냈는지와 축하 메시지는 받는 사람에게만 보여서, 금액 눈치 볼 필요 없어요.",
    ],
  },
  {
    q: "누구나 이용할 수 있나요?",
    a: ["만 14세 이상만 이용할 수 있어요.", "미성년자는 본인 용돈 범위 안에서만 이용해 주세요. 선물을 강요하거나 부적절한 선물 요청이 보이면 위시리스트 하단의 [부적절한 선물 신고하기]로 알려 주세요."],
  },
  {
    q: "취소나 환불은 어떻게 되나요?",
    a: [
      "송금한 날부터 7일 이내이고 선물이 아직 사용되지 않았다면 전액 환불받을 수 있어요.",
      "선물을 주문했거나 기프티콘으로 바꾼 뒤에는 '사용'된 것으로 보아 환불이 제한돼요. 선물 총액을 넘겨 반영되지 못한 송금은 보낸 계좌로 전액 돌려드려요.",
    ],
  },
];
