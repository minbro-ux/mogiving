/**
 * 텔레그램 큐레이션 승인 리스너 — 운영자 PC에서 켜 둔다: npm run curation:bot
 *
 * 유저가 메인 [큐레이션 요청하기]로 상품 링크를 보내면 /api/curation-request가 운영자 텔레그램에
 * [✅ 승인 및 등록] · [❌ 반려] 버튼이 달린 알림을 보낸다. 이 리스너가 Long Polling(getUpdates)으로 버튼을 받아
 *   승인 → 상품 페이지에서 상품명·브랜드·KRW 정가·옵션·대표 사진 추출 → data/curatedItems.ts에 추가
 *        → npm test · npm run build → git commit · push(main) → Vercel 운영 배포 → 완료 회신
 *   반려 → 버튼 제거 후 회신
 *   /add 상품명 | 가격 | URL → 추출 없이 같은 방식으로 등록 (자동 추출이 막힌 쇼핑몰용)
 *   /add URL → 그 주소로 자동 추출을 시도 (승인 버튼과 같음)
 *   사진 → 6초 안에 연달아 온 사진(앨범 포함)을 한 묶음으로:
 *     첫 장(가격·상품명 캡처)은 Claude Code CLI(claude -p) 비전으로 브랜드·상품명·최종 판매가만 읽고,
 *     마지막 장(깔끔한 제품 사진)을 자르지 않고 흰 배경 800x800 정사각형 가운데에 맞춰 대표 사진으로 저장. 1장이면 그 사진을.
 *     구매처 주소는 사진 캡션의 https://… 또는, 없으면 마지막으로 자동 추출에 실패한 주소(lastFailedUrl, .data/에 저장)
 *   사진 + 캡션 "/photo c25" → 새 카드 없이 c25의 대표 사진만 교체
 *   /edit c25 카테고리 패션/잡화 (이름 · 가격 · 카테고리 · 브랜드 · 링크) → 그 항목만 수정
 *   모든 변경은 같은 흐름: 작업 폴더 → npm test · build → commit · push(main). 작업은 하나씩 차례로 처리한다
 *
 * - TELEGRAM_CHAT_ID 채팅(운영자 본인)의 버튼·명령만 처리한다. 토큰·채팅 ID는 환경변수 또는 .env.local
 * - 작업은 별도 git worktree(기본 ../mogiving-curation-bot, CURATION_BOT_DIR로 변경)에서 origin/main 기준으로 한다.
 *   지금 작업 중인 폴더·브랜치는 건드리지 않는다
 * - 상품 페이지는 한 번만 연다. 막히면 재시도하지 않고 /add 형식을 안내한다
 *
 * 점검용 (텔레그램 없이):
 *   npm run curation:bot -- --dry-run <상품 URL>   추출 결과와 들어갈 코드만 출력 (파일·git 없음)
 *   npm run curation:bot -- --check [상품 URL]     작업 폴더에서 등록 → npm test → npm run build까지 하고 되돌림 (커밋·푸시 안 함)
 *   npm run curation:bot -- --vision <사진> [URL]  캡처에서 읽은 브랜드·상품명·가격과 들어갈 코드만 확인
 */
// 프로젝트 TS 파일은 tsx가 CommonJS로 읽으므로 기본 import(module.exports)로 받는다
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import m1 from "../data/curatedItems.ts";
const { curatedPieceUnit } = m1;
import m2 from "../lib/curationRequest.ts";
const { parseCurationAlert, parseCurationCallback } = m2;
import m3 from "../lib/fee.ts";
const { goalWithFee } = m3;
import m4 from "../lib/pageFetch.ts";
const { fetchProductHtml } = m4;
import m5 from "../lib/publicUrl.ts";
const { isPublicHttpUrl } = m5;
import m6 from "./curation/core.ts";
const { applyEdit, buildItemSource, captionUrl, EDIT_HELP, extractProduct, findRegisteredUrl, guessCategory, insertItem, nextCuratedId, parseAddCommand, parseAddUrl, parseEditCommand, parsePhotoCaption, parseVisionResult, screenshotProduct, screenshotPrompt, setItemImage } = m6;

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WORKTREE = resolve(process.env.CURATION_BOT_DIR || join(REPO, "..", "mogiving-curation-bot"));
const DATA_FILE = "data/curatedItems.ts";
const LEGACY_FILE = "lib/mock.ts";
const IMAGE_DIR = "public/images/curated";
const PYTHON = process.env.PYTHON || "python";
const PAGE_TIMEOUT_MS = 15_000;
const IMAGE_TIMEOUT_MS = 20_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ADD_HELP = "/add 상품명 | 가격 | URL";
const FAIL_HELP = `❌ 자동 추출 실패 — 아래 형식으로 답장해 주시면 바로 등록할게요:\n${ADD_HELP}\n또는 쇼핑몰 화면 스크린샷(상품명·가격·사진이 보이게)을 보내 주시면 사진으로 인식해 이 주소로 등록할게요.`;
/** 스크린샷 분석 (Claude Code CLI). 모델은 CURATION_VISION_MODEL로 바꿀 수 있다 */
const CLAUDE = process.env.CLAUDE_CLI || "claude";
const VISION_MODEL = process.env.CURATION_VISION_MODEL || "sonnet";
const VISION_TIMEOUT_MS = 180_000;
const STATE_FILE = join(REPO, ".data", "curation-bot-state.json");
/** 이 시간 안에 연달아 온 사진은 한 묶음 (정보 캡처 + 제품 사진) */
const PHOTO_GROUP_WAIT_MS = 6_000;

/* --------------------------------- 설정 --------------------------------- */

function loadEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}
const fileEnv = loadEnvFile(join(REPO, ".env.local"));
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || fileEnv.TELEGRAM_BOT_TOKEN;
const CHAT_ID = String(process.env.TELEGRAM_CHAT_ID || fileEnv.TELEGRAM_CHAT_ID || "");

const log = (...a) => console.log(new Date().toLocaleTimeString("ko-KR", { hour12: false }), ...a);

/* ------------------------- 마지막 실패 주소 (재시작해도 유지) ------------------------- */

function readState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
}
function writeState(patch) {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    writeFileSync(STATE_FILE, JSON.stringify({ ...readState(), ...patch }, null, 2));
  } catch (e) {
    log("상태 저장 실패", e.message);
  }
}
const rememberFailedUrl = (url) => {
  writeState({ lastFailedUrl: url, lastFailedAt: new Date().toISOString() });
  log("lastFailedUrl 기억", url);
};
const lastFailedUrl = () => readState().lastFailedUrl || null;
const clearFailedUrl = (url) => {
  if (lastFailedUrl() === url) writeState({ lastFailedUrl: null, lastFailedAt: null });
};

/* -------------------------------- 텔레그램 -------------------------------- */

async function tg(method, body, timeoutMs = 15_000) {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) {
    const err = new Error(`${method} 실패: ${res.status} ${json.description ?? ""}`);
    err.status = res.status;
    throw err;
  }
  return json.result;
}

/** 실패해도 흐름을 멈추지 않는 회신 */
async function say(text, replyTo) {
  try {
    await tg("sendMessage", {
      chat_id: CHAT_ID,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    });
  } catch (e) {
    log("회신 실패", e.message);
  }
}

async function setButtons(messageId, inlineKeyboard) {
  try {
    await tg("editMessageReplyMarkup", { chat_id: CHAT_ID, message_id: messageId, reply_markup: { inline_keyboard: inlineKeyboard } });
  } catch (e) {
    // 이미 같은 상태(버튼 없음)면 "message is not modified" — 무시
    log("버튼 변경 실패", e.message);
  }
}

const requestButtons = (id) => [
  [
    { text: "✅ 승인 및 등록", callback_data: `approve_curation:${id}` },
    { text: "❌ 반려", callback_data: `reject_curation:${id}` },
  ],
];

/* --------------------------------- 작업 큐 --------------------------------- */

/** 등록·수정·배포는 작업 폴더 하나를 쓰므로 하나씩 차례로 */
let queue = Promise.resolve();
const enqueue = (label, fn) => {
  queue = queue.then(fn).catch((e) => log(`${label} 오류`, e.message));
  return queue;
};

/* ---------------------------- 명령 실행 (git·npm) ---------------------------- */

function run(cmd, args, { cwd = WORKTREE, shell = false, input, timeoutMs, stdoutOnly = false } = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(cmd, args, { cwd, shell, windowsHide: true, env: { ...process.env, FORCE_COLOR: "0", NEXT_TELEMETRY_DISABLED: "1" } });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    const timer = timeoutMs ? setTimeout(() => child.kill(), timeoutMs) : null;
    child.on("error", (e) => resolvePromise({ code: -1, out: String(e) }));
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolvePromise({ code, out: stdoutOnly ? out : out + err, err });
    });
    if (input !== undefined) child.stdin.end(input);
  });
}

async function must(cmd, args, opts) {
  const r = await run(cmd, args, opts);
  if (r.code !== 0) throw new Error(`${[cmd, ...args].join(" ")} 실패\n${r.out.trim().split("\n").slice(-15).join("\n")}`);
  return r.out.trim();
}

const npm = (script) => must(`npm ${script}`, [], { shell: true });

/** 리스너 전용 작업 폴더를 origin/main 최신으로 맞춘다 (이 폴더의 변경은 매번 버린다) */
async function syncWorktree() {
  if (!existsSync(join(WORKTREE, ".git"))) {
    log("작업 폴더 만들기", WORKTREE);
    await must("git", ["fetch", "origin", "main"], { cwd: REPO });
    await must("git", ["worktree", "add", "--detach", WORKTREE, "origin/main"], { cwd: REPO });
  }
  // 의존성은 원래 폴더의 node_modules를 같이 쓴다 (Windows는 관리자 권한이 필요 없는 junction)
  if (!existsSync(join(WORKTREE, "node_modules"))) symlinkSync(join(REPO, "node_modules"), join(WORKTREE, "node_modules"), "junction");
  // 빌드가 같은 환경변수를 보도록 .env.local을 맞춘다 (git에는 올라가지 않는 파일)
  if (existsSync(join(REPO, ".env.local"))) copyFileSync(join(REPO, ".env.local"), join(WORKTREE, ".env.local"));
  await must("git", ["fetch", "origin", "main"]);
  await must("git", ["reset", "--hard", "origin/main"]);
  await must("git", ["clean", "-fdq", "--", "data", IMAGE_DIR]);
}

/* ------------------------------- 사진 저장 ------------------------------- */

/**
 * 대표 사진을 흰 배경 800x800 JPG로 저장. 실패하면 undefined (이모지 썸네일로 등록)
 * source: 사진 주소(문자열, 한 번만 받음) 또는 { file, box } (텔레그램 스크린샷 + 상품 사진 영역)
 */
async function saveImage(source, id) {
  if (!source) return undefined;
  if (typeof source === "object") return source.raw ? squareOriginalImage(source.file, `${id}`) : processImage(source.file, id, source.box, "image/jpeg", false);
  try {
    const u = new URL(source);
    if (!isPublicHttpUrl(u)) return undefined;
    const res = await fetch(u, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS), headers: { "User-Agent": "Mozilla/5.0", Accept: "image/*" } });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\//.test(type)) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return undefined;
    const tmp = join(tmpdir(), `mogiving-curation-${id}-${Date.now()}`);
    writeFileSync(tmp, buf);
    return await processImage(tmp, id, null, type, true);
  } catch (e) {
    log("사진 저장 실패", e.message);
    return undefined;
  }
}

/**
 * 직접 올린 제품 사진: 상품 영역을 따로 잘라내지 않고, 둘레의 밝은 배경만 걷어 흰 배경 800x800 정사각형 가운데에 맞춘다.
 * 세로·가로 사진을 그대로 두면 정사각 카드 안에 사진 배경이 좁은 직사각형으로 보이기 때문 (2026-12-05 c25).
 * Python(Pillow)이 없거나 실패하면 원본 그대로
 */
async function squareOriginalImage(file, baseName) {
  try {
    const dir = join(WORKTREE, IMAGE_DIR);
    mkdirSync(dir, { recursive: true });
    const jpg = join(dir, `${baseName}.jpg`);
    const r = await run(PYTHON, ["-I", join(REPO, "scripts", "curation", "process_image.py"), file, jpg], { cwd: REPO });
    if (r.code === 0 && existsSync(jpg)) return `/images/curated/${baseName}.jpg`;
    log("사진 정사각형 정리 실패, 원본 사용", r.out.trim().slice(0, 200));
  } catch (e) {
    log("사진 정사각형 정리 실패, 원본 사용", e.message);
  }
  return copyOriginalImage(file, baseName);
}

/** 원본 파일 그대로 (확장자 유지). 정사각형 정리에 실패했을 때만 쓴다 */
function copyOriginalImage(file, baseName) {
  const ext = (/\.(jpe?g|png|webp)$/i.exec(file)?.[1] ?? "jpg").toLowerCase().replace("jpeg", "jpg");
  const dir = join(WORKTREE, IMAGE_DIR);
  mkdirSync(dir, { recursive: true });
  copyFileSync(file, join(dir, `${baseName}.${ext}`));
  return `/images/curated/${baseName}.${ext}`;
}

/** 로컬 사진 → (영역이 있으면 정사각형으로 잘라) 흰 배경 800x800 JPG. Python이 없으면 원본 그대로 */
async function processImage(tmp, id, box, type, removeTmp) {
  try {
    const dir = join(WORKTREE, IMAGE_DIR);
    mkdirSync(dir, { recursive: true });
    const jpg = join(dir, `${id}.jpg`);
    const boxArgs = box ? [box.x, box.y, box.w, box.h].map(String) : [];
    const processed = await run(PYTHON, ["-I", join(REPO, "scripts", "curation", "process_image.py"), tmp, jpg, ...boxArgs], { cwd: REPO });
    if (processed.code === 0 && existsSync(jpg)) {
      if (removeTmp) rmSync(tmp, { force: true });
      return `/images/curated/${id}.jpg`;
    }
    // Python(Pillow)이 없으면 원본 그대로
    log("사진 정리 실패, 원본 사용", processed.out.trim().slice(0, 200));
    const ext = /png/.test(type) ? "png" : /webp/.test(type) ? "webp" : /jpe?g/.test(type) ? "jpg" : null;
    if (!ext) return undefined;
    copyFileSync(tmp, join(dir, `${id}.${ext}`));
    if (removeTmp) rmSync(tmp, { force: true });
    return `/images/curated/${id}.${ext}`;
  } catch (e) {
    log("사진 저장 실패", e.message);
    return undefined;
  }
}

/* ------------------------------- 등록 작업 ------------------------------- */

const won = (n) => `${n.toLocaleString("ko-KR")}원`;

/**
 * 상품 정보 → curatedItems.ts 추가 → 테스트·빌드 → 커밋·푸시. 성공하면 요약, 실패하면 throw.
 * 이미 같은 주소가 있으면 { duplicate }
 */
async function register(product, { note, imageSourceUrl, imageFile, publish = true }) {
  await syncWorktree();
  const dataPath = join(WORKTREE, DATA_FILE);
  const source = readFileSync(dataPath, "utf8");
  const existing = findRegisteredUrl(source, product.url);
  if (existing) return { duplicate: existing };

  const id = nextCuratedId(source, readFileSync(join(WORKTREE, LEGACY_FILE), "utf8"));
  const category = guessCategory(product);
  const imageUrl = await saveImage(imageFile ?? imageSourceUrl ?? product.imageUrl, id);
  const itemSource = buildItemSource({ id, product, category, imageUrl, note });
  writeFileSync(dataPath, insertItem(source, itemSource), "utf8");

  try {
    log("테스트", id);
    await npm("test");
    log("빌드", id);
    await npm("run build");
    if (!publish) {
      // 점검 모드: 커밋·푸시 없이 작업 폴더를 되돌린다
      const max = Math.max(product.price, ...product.options.map((o) => o.price));
      await run("git", ["reset", "--hard", "origin/main"]);
      await run("git", ["clean", "-fdq", "--", "data", IMAGE_DIR]);
      return { id, category, imageUrl, commit: "(점검 모드: 커밋·푸시 안 함)", unit: curatedPieceUnit(max), maxPrice: max };
    }
    await must("git", ["add", DATA_FILE, `${IMAGE_DIR}/`]);
    await must("git", ["commit", "-q", "-m", `data: 큐레이션 추가 — ${product.name} (${id}, 텔레그램 승인)`]);
    const commit = (await must("git", ["rev-parse", "--short", "HEAD"])).trim();
    log("푸시", commit);
    await must("git", ["push", "origin", "HEAD:main"]);
    const max = Math.max(product.price, ...product.options.map((o) => o.price));
    return { id, category, imageUrl, commit, unit: curatedPieceUnit(max), maxPrice: max };
  } catch (e) {
    await run("git", ["reset", "--hard", "origin/main"]);
    await run("git", ["clean", "-fdq", "--", "data", IMAGE_DIR]);
    throw e;
  }
}

/**
 * 카드 수정 공통 흐름: 작업 폴더 최신화 → mutate(원본 내용)로 새 내용 → npm test · build → commit · push.
 * mutate는 { source, summary } 또는 { error }를 돌려준다. 실패하면 작업 폴더를 되돌리고 throw
 */
async function publishEdit(mutate, commitMessage) {
  await syncWorktree();
  const dataPath = join(WORKTREE, DATA_FILE);
  const result = await mutate(readFileSync(dataPath, "utf8"));
  if (result.error) return result;
  writeFileSync(dataPath, result.source, "utf8");
  try {
    log("테스트·빌드", commitMessage);
    await npm("test");
    await npm("run build");
    await must("git", ["add", "-A", "--", DATA_FILE, `${IMAGE_DIR}/`]);
    await must("git", ["commit", "-q", "-m", commitMessage]);
    const commit = (await must("git", ["rev-parse", "--short", "HEAD"])).trim();
    await must("git", ["push", "origin", "HEAD:main"]);
    log("푸시", commit);
    return { ...result, commit };
  } catch (e) {
    await run("git", ["reset", "--hard", "origin/main"]);
    await run("git", ["clean", "-fdq", "--", "data", IMAGE_DIR]);
    throw e;
  }
}

function doneMessage(product, r) {
  const pieces = (p) => Math.ceil(goalWithFee(p) / r.unit);
  const priceText = product.options.length && r.maxPrice !== product.price ? `${won(product.price)}~${won(r.maxPrice)}` : won(product.price);
  return [
    `✅ ${product.name} 큐레이션 등록 및 운영 배포 완료!`,
    "",
    `카드 ${r.id} · ${product.brand} · ${r.category}`,
    `정가 ${priceText} · 1조각 ${won(r.unit)} × ${pieces(product.price)}${r.maxPrice !== product.price ? `~${pieces(r.maxPrice)}` : ""}조각`,
    product.options.length ? `옵션 ${product.options.length}개: ${product.options.map((o) => o.label).join(", ").slice(0, 300)}` : "옵션 없음",
    `사진 ${r.imageUrl ? "연결됨" : "없음 (이모지)"} · 커밋 ${r.commit}`,
    "Vercel 반영까지 1~2분 걸려요. 이름·카테고리를 다듬으려면 data/curatedItems.ts에서 고치면 돼요.",
  ].join("\n");
}

async function approve(cb, request) {
  const messageId = cb.message.message_id;
  await setButtons(messageId, []);
  await say(`⏳ ${request.url} 정보를 불러와 큐레이션에 등록 중입니다...`, messageId);

  // 상품 페이지는 한 번만 연다 (막히면 재시도 없이 /add 안내)
  const html = await fetchProductHtml(request.url, { deadlineMs: PAGE_TIMEOUT_MS, maxBytes: 4_000_000 });
  const product = html ? extractProduct(html, request.url) : null;
  if (!product) {
    log("추출 실패", request.url, html ? "(상품명·정가 없음)" : "(페이지 열기 실패)");
    rememberFailedUrl(request.url);
    await say(FAIL_HELP, messageId);
    await setButtons(messageId, [[{ text: "❌ 반려", callback_data: `reject_curation:${request.id}` }]]);
    return;
  }
  await finishRegister(product, { note: `${today()} 텔레그램 승인으로 자동 등록 (요청 ID ${request.id})`, replyTo: messageId, retryButtons: requestButtons(request.id) });
}

async function finishRegister(product, { note, replyTo, retryButtons, imageSourceUrl, imageFile, headline }) {
  try {
    const r = await register(product, { note, imageSourceUrl, imageFile });
    if (r.duplicate) {
      await say(`ℹ️ 이미 큐레이션에 있는 상품이에요 (${r.duplicate}). 등록하지 않았어요.`, replyTo);
      return;
    }
    log("등록 완료", r.id, product.name);
    clearFailedUrl(product.url);
    const message = doneMessage(product, r);
    await say(headline ? message.replace(/^.*\n/, `${headline}\n`) : message, replyTo);
  } catch (e) {
    log("등록 실패", e.message);
    await say(`❌ 등록 중 오류가 나서 운영에는 반영하지 않았어요.\n${String(e.message).slice(0, 1500)}`, replyTo);
    if (retryButtons && replyTo) await setButtons(replyTo, retryButtons);
  }
}

const today = () => new Date().toLocaleDateString("sv-SE");

async function reject(cb) {
  await setButtons(cb.message.message_id, []);
  await say("🚫 큐레이션 요청을 반려했습니다.", cb.message.message_id);
}

/** /add 상품명 | 가격 | URL — 사진은 상품 페이지의 대표 사진을 한 번만 시도 */
async function addCommand(msg) {
  const onlyUrl = parseAddUrl(msg.text);
  if (onlyUrl) return addUrlCommand(msg, onlyUrl);
  const parsed = parseAddCommand(msg.text);
  if (!parsed.ok) {
    await say(`❌ ${parsed.reason}\n${ADD_HELP}`, msg.message_id);
    return;
  }
  const product = parsed.value;
  await say(`⏳ ${product.name} (${won(product.price)}) 큐레이션에 등록 중입니다...`, msg.message_id);
  const html = await fetchProductHtml(product.url, { deadlineMs: PAGE_TIMEOUT_MS, maxBytes: 4_000_000 });
  const imageSourceUrl = html ? extractProduct(html, product.url)?.imageUrl ?? /<meta[^>]+og:image["'][^>]+content=["']([^"']+)/i.exec(html)?.[1]?.replace(/&amp;/g, "&") : undefined;
  let absoluteImage;
  try {
    absoluteImage = imageSourceUrl ? new URL(imageSourceUrl, product.url).toString() : undefined;
  } catch {
    absoluteImage = undefined;
  }
  await finishRegister(product, { note: `${today()} 텔레그램 /add로 수동 등록`, replyTo: msg.message_id, imageSourceUrl: absoluteImage });
}

/* ------------------------------- 업데이트 처리 ------------------------------- */

const fromOwner = (chatId, fromId) => String(chatId) === CHAT_ID && (CHAT_ID.startsWith("-") || String(fromId) === CHAT_ID);

async function handleCallback(cb) {
  const action = parseCurationCallback(cb.data);
  if (!fromOwner(cb.message?.chat?.id, cb.from?.id)) {
    await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "권한이 없어요" }).catch(() => {});
    return;
  }
  // 본문에서 요청 ID·URL을 읽는다. ID가 버튼과 다르거나 없어도(예전에 깨진 형식으로 보내진 알림) URL만 찾으면 처리한다
  const parsed = parseCurationAlert(cb.message?.text, cb.message?.entities);
  if (!action || !parsed) {
    log("요청 정보를 읽지 못함", JSON.stringify({ data: cb.data, text: cb.message?.text?.slice(0, 300) }));
    await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "요청 정보를 읽지 못했어요" }).catch(() => {});
    return;
  }
  if (parsed.id !== action.id) log("본문 요청 ID가 버튼과 달라 URL로 처리", JSON.stringify({ button: action.id, text: parsed.id }));
  const request = { id: action.id, url: parsed.url };
  await tg("answerCallbackQuery", { callback_query_id: cb.id, text: action.action === "approve" ? "등록을 시작할게요" : "반려했어요" }).catch(() => {});
  log(action.action === "approve" ? "승인" : "반려", request.id, request.url);
  enqueue(action.action, () => (action.action === "approve" ? approve(cb, request) : reject(cb)));
}

async function handleMessage(msg) {
  if (!fromOwner(msg.chat?.id, msg.from?.id)) return;
  const imageDoc = msg.document && /^image\//.test(msg.document.mime_type ?? "") ? msg.document : null;
  if (msg.photo?.length || imageDoc) return bufferPhoto(msg, imageDoc);
  if (!msg.text) return;
  const text = msg.text.trim();
  if (/^\/add(@\w+)?(\s|$)/i.test(text)) enqueue("add", () => addCommand(msg));
  else if (/^\/edit(@\w+)?(\s|$)/i.test(text)) enqueue("edit", () => editCommand(msg));
  else if (/^\/(start|help)(@\w+)?$/i.test(text))
    await say(
      [
        "큐레이션 승인 리스너가 켜져 있어요.",
        "- 요청 알림의 [✅ 승인 및 등록] / [❌ 반려]",
        "- 주소로 자동 등록: /add URL",
        `- 수동 등록: ${ADD_HELP}`,
        `- 사진 등록: 가격·상품명 캡처 + 깔끔한 제품 사진을 연달아(또는 앨범으로) 보내기. 캡션에 주소, 없으면 마지막 실패 주소${lastFailedUrl() ? ` ${lastFailedUrl()}` : ""}`,
        "- 사진 교체: 사진 캡션에 /photo 카드ID",
        `- 항목 수정: ${EDIT_HELP}`,
      ].join("\n"),
      msg.message_id,
    );
}

/** /add URL — 승인 버튼과 같은 자동 추출. 실패하면 주소를 기억하고 스크린샷·/add 형식을 안내 */
async function addUrlCommand(msg, url) {
  await say(`⏳ ${url} 정보를 불러와 큐레이션에 등록 중입니다...`, msg.message_id);
  const html = await fetchProductHtml(url, { deadlineMs: PAGE_TIMEOUT_MS, maxBytes: 4_000_000 });
  const product = html ? extractProduct(html, url) : null;
  if (!product) {
    log("추출 실패", url, html ? "(상품명·정가 없음)" : "(페이지 열기 실패)");
    rememberFailedUrl(url);
    await say(FAIL_HELP, msg.message_id);
    return;
  }
  await finishRegister(product, { note: `${today()} 텔레그램 /add URL로 자동 등록`, replyTo: msg.message_id });
}

/* ------------------------------- 스크린샷 등록 ------------------------------- */

/** 텔레그램 사진(가장 큰 해상도) 또는 이미지 파일을 내려받아 임시 폴더에 저장 */
async function downloadTelegramImage(fileId) {
  const file = await tg("getFile", { file_id: fileId });
  if (!file.file_path || (file.file_size ?? 0) > 20 * 1024 * 1024) throw new Error("사진을 받을 수 없어요 (20MB 초과 또는 경로 없음)");
  const res = await fetch(`https://api.telegram.org/file/bot${TOKEN}/${file.file_path}`, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`사진 다운로드 실패 (${res.status})`);
  const ext = (/\.(jpe?g|png|webp)$/i.exec(file.file_path)?.[1] ?? "jpg").toLowerCase();
  const dir = join(tmpdir(), `mogiving-shot-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const name = `shot.${ext}`;
  writeFileSync(join(dir, name), Buffer.from(await res.arrayBuffer()));
  return { dir, name, path: join(dir, name) };
}

/**
 * Claude Code CLI로 스크린샷 분석. 사진만 있는 임시 폴더에서 Read 도구만 허용해 실행하고,
 * 결과 JSON은 parseVisionResult가 다시 검사한다 (사진 속 글자는 지시가 아니라 데이터)
 */
async function analyzeScreenshot(shot) {
  // Windows의 claude는 .cmd라 셸로 실행한다. 인자는 모두 고정값이고 지시문은 stdin으로 넘긴다
  const args = ["-p", "--output-format", "json", "--model", VISION_MODEL, "--max-turns", "4", "--allowedTools", "Read", "--disallowedTools", "Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Agent"];
  if (!/^[A-Za-z0-9_.:-]+$/.test(VISION_MODEL)) throw new Error("CURATION_VISION_MODEL 형식이 올바르지 않아요");
  const r = await run([CLAUDE, ...args].join(" "), [], { cwd: shot.dir, shell: true, input: screenshotPrompt(shot.name), timeoutMs: VISION_TIMEOUT_MS, stdoutOnly: true });
  if (r.code !== 0) log("claude 분석 실패", r.code, (r.err || r.out).trim().slice(0, 300));
  return r.code === 0 ? parseVisionResult(r.out) : null;
}

/* --------------------------- 사진 묶음 (캡처 + 제품 사진) --------------------------- */

let photoBuffer = [];
let photoTimer = null;

/** 사진이 오면 잠깐 모았다가(앨범·연속 전송) 한 묶음으로 처리 */
function bufferPhoto(msg, imageDoc) {
  const fileId = imageDoc ? imageDoc.file_id : msg.photo[msg.photo.length - 1].file_id;
  photoBuffer.push({ msg, fileId });
  if (photoTimer) clearTimeout(photoTimer);
  photoTimer = setTimeout(() => {
    const group = photoBuffer;
    photoBuffer = [];
    photoTimer = null;
    enqueue("사진", () => handlePhotoGroup(group));
  }, PHOTO_GROUP_WAIT_MS);
}

async function handlePhotoGroup(group) {
  const last = group[group.length - 1];
  const replyTo = last.msg.message_id;
  const captions = group.map((g) => g.msg.caption).filter(Boolean);
  const photoTarget = captions.map(parsePhotoCaption).find(Boolean);
  if (photoTarget) return replacePhoto(photoTarget, last, replyTo);

  const url = captions.map(captionUrl).find(Boolean) ?? lastFailedUrl();
  if (!url) {
    await say("❌ 어느 상품 주소로 등록할지 모르겠어요. 사진 캡션에 상품 링크(https://…)를 같이 적어 보내 주세요.", replyTo);
    return;
  }
  const info = group[0];
  await say(
    group.length > 1
      ? `⏳ 사진 ${group.length}장 받았어요. 첫 장에서 상품 정보를 읽고, 마지막 장을 흰 배경 정사각형으로 맞춰 대표 사진으로 등록할게요...\n구매처: ${url}`
      : `⏳ 사진에서 상품 정보를 읽고, 이 사진을 흰 배경 정사각형으로 맞춰 대표 사진으로 등록할게요...\n구매처: ${url}`,
    replyTo,
  );
  const shots = [];
  try {
    const infoShot = await downloadTelegramImage(info.fileId);
    shots.push(infoShot);
    const productShot = group.length > 1 ? await downloadTelegramImage(last.fileId) : infoShot;
    if (productShot !== infoShot) shots.push(productShot);
    log("사진 분석", url, `${group.length}장`);
    const seen = await analyzeScreenshot(infoShot);
    if (!seen) {
      await say(`❌ 첫 번째 사진에서 상품명·판매 가격을 읽지 못했어요. 가격·상품명이 보이는 캡처를 먼저 보내 주시거나 아래 형식으로 보내 주세요:\n${ADD_HELP}`, replyTo);
      return;
    }
    const product = screenshotProduct(seen, url);
    log("사진 인식", JSON.stringify({ brand: seen.brand, name: seen.name, price: seen.price, url }));
    await finishRegister(product, {
      note: `${today()} 텔레그램 사진으로 등록`,
      replyTo,
      imageFile: { file: productShot.path, raw: true },
      headline: `✅ ${product.brand} - ${product.name} / ${product.price.toLocaleString("ko-KR")}원 스크린샷으로 큐레이션 등록 및 운영 배포 완료!`,
    });
  } catch (e) {
    log("사진 처리 실패", e.message);
    await say(`❌ 사진을 처리하지 못했어요: ${String(e.message).slice(0, 300)}`, replyTo);
  } finally {
    for (const shot of shots) rmSync(shot.dir, { recursive: true, force: true });
  }
}

/** /photo cNN: 카드 대표 사진만 교체 (흰 배경 정사각형으로 맞춤, 캐시가 남지 않게 새 파일 이름) */
async function replacePhoto(id, item, replyTo) {
  await say(`⏳ ${id} 대표 사진을 바꾸는 중입니다...`, replyTo);
  let shot;
  try {
    shot = await downloadTelegramImage(item.fileId);
    const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
    const r = await publishEdit(async (source) => {
      const imageUrl = await squareOriginalImage(shot.path, `${id}-${stamp}`);
      let next;
      try {
        next = setItemImage(source, id, imageUrl);
      } catch (e) {
        return { error: e.message };
      }
      // 이 카드만 쓰던 예전 사진 파일은 지운다
      const prev = next.previous;
      if (prev && new RegExp(`^/images/curated/${id}(-\\d+)?\\.\\w+$`).test(prev) && !next.source.includes(`"${prev}"`) && !readFileSync(join(WORKTREE, LEGACY_FILE), "utf8").includes(`"${prev}"`))
        rmSync(join(WORKTREE, "public", prev), { force: true });
      return { source: next.source, summary: `${id} 사진 교체`, optionImages: next.optionImages };
    }, `data: 큐레이션 ${id} 대표 사진 교체 (텔레그램)`);
    if (r.error) {
      await say(`❌ ${r.error}`, replyTo);
      return;
    }
    await say(`🖼️ ${id} 대표 사진 교체 및 운영 배포 완료! (커밋 ${r.commit})${r.optionImages ? "\n※ 이 카드는 옵션마다 사진이 따로 있어서, 옵션 사진은 그대로예요." : ""}`, replyTo);
  } catch (e) {
    log("사진 교체 실패", e.message);
    await say(`❌ 사진 교체 중 오류가 나서 운영에는 반영하지 않았어요.\n${String(e.message).slice(0, 1500)}`, replyTo);
  } finally {
    if (shot) rmSync(shot.dir, { recursive: true, force: true });
  }
}

/** /edit cNN 항목 새값 */
async function editCommand(msg) {
  const parsed = parseEditCommand(msg.text);
  if (!parsed.ok) {
    await say(`❌ ${parsed.reason}`, msg.message_id);
    return;
  }
  await say(`⏳ ${parsed.id} 수정 중입니다...`, msg.message_id);
  try {
    const r = await publishEdit(async (source) => {
      const e = applyEdit(source, parsed.id, parsed.field, parsed.value);
      return e.ok ? { source: e.source, summary: e.summary } : { error: e.reason };
    }, `data: 큐레이션 ${parsed.id} 수정 — ${parsed.field} (텔레그램)`);
    if (r.error) {
      await say(`❌ ${r.error}`, msg.message_id);
      return;
    }
    await say(`✏️ ${parsed.id} ${r.summary} 수정 및 운영 배포 완료! (커밋 ${r.commit})`, msg.message_id);
  } catch (e) {
    log("수정 실패", e.message);
    await say(`❌ 수정 중 오류가 나서 운영에는 반영하지 않았어요.\n${String(e.message).slice(0, 1500)}`, msg.message_id);
  }
}

async function poll() {
  let offset = 0;
  for (;;) {
    let updates;
    try {
      updates = await tg("getUpdates", { offset, timeout: 50, allowed_updates: ["message", "callback_query"] }, 60_000);
    } catch (e) {
      if (e.status === 409) {
        console.error("다른 곳에서 같은 봇의 getUpdates(또는 웹훅)가 돌고 있어요. 리스너는 하나만 켜 주세요.");
        process.exit(1);
      }
      if (e.status === 401 || e.status === 404) {
        console.error("TELEGRAM_BOT_TOKEN이 올바르지 않아요.");
        process.exit(1);
      }
      log("getUpdates 오류, 5초 뒤 다시 연결", e.message);
      await new Promise((r) => setTimeout(r, 5_000));
      continue;
    }
    for (const u of updates) {
      offset = u.update_id + 1;
      try {
        if (u.callback_query) await handleCallback(u.callback_query);
        else if (u.message) await handleMessage(u.message);
      } catch (e) {
        log("처리 오류", e.message);
      }
    }
  }
}

/* --------------------------------- 시작 --------------------------------- */

async function dryRun(url) {
  const html = await fetchProductHtml(url, { deadlineMs: PAGE_TIMEOUT_MS, maxBytes: 4_000_000 });
  if (!html) return console.log("페이지를 열지 못했어요 (차단·시간 초과·HTML 아님) → 실제로는 /add 안내");
  const product = extractProduct(html, url);
  if (!product) return console.log("상품명·KRW 정가를 찾지 못했어요 → 실제로는 /add 안내");
  console.log(JSON.stringify(product, null, 2));
  console.log(`\n카테고리 추정: ${guessCategory(product)}\n\n들어갈 코드:`);
  console.log(buildItemSource({ id: "cNN", product, category: guessCategory(product), imageUrl: product.imageUrl ? "/images/curated/cNN.jpg" : undefined, note: "dry-run" }));
}

async function check(url) {
  if (!url) {
    await syncWorktree();
    log("테스트 (작업 폴더)");
    await npm("test");
    log("빌드 (작업 폴더)");
    await npm("run build");
    return console.log("✅ 작업 폴더에서 테스트·빌드 성공");
  }
  const html = await fetchProductHtml(url, { deadlineMs: PAGE_TIMEOUT_MS, maxBytes: 4_000_000 });
  const product = html ? extractProduct(html, url) : null;
  if (!product) return console.log(`❌ 자동 추출 실패 — 실제로는 ${ADD_HELP} 안내`);
  const r = await register(product, { note: "점검", publish: false });
  console.log(r.duplicate ? `ℹ️ 이미 등록된 상품 (${r.duplicate})` : doneMessage(product, r).replace("큐레이션 등록 및 운영 배포 완료!", "점검 통과 (등록·테스트·빌드 성공, 되돌림)"));
}

async function visionCheck(file, url) {
  const { dirname: dn, basename: bn } = await import("node:path");
  const seen = await analyzeScreenshot({ dir: dn(resolve(file)), name: bn(file), path: resolve(file) });
  console.log("인식 결과:", seen);
  if (!seen) return;
  const product = screenshotProduct(seen, url || "https://example.com/p");
  console.log(buildItemSource({ id: "cNN", product, category: guessCategory(product), imageUrl: "/images/curated/cNN.jpg", note: "vision 점검 (사진은 흰 배경 정사각형으로 저장)" }));
}

const args = process.argv.slice(2);
if (args[0] === "--vision") {
  await visionCheck(args[1], args[2]);
} else if (args[0] === "--check") {
  await check(args[1]);
} else if (args[0] === "--dry-run") {
  if (!args[1]) {
    console.error("사용법: npm run curation:bot -- --dry-run <상품 URL>");
    process.exit(1);
  }
  await dryRun(args[1]);
} else {
  if (!TOKEN || !CHAT_ID) {
    console.error("TELEGRAM_BOT_TOKEN·TELEGRAM_CHAT_ID가 없어요 (.env.local 또는 환경변수)");
    process.exit(1);
  }
  const me = await tg("getMe", {});
  log(`@${me.username} 큐레이션 승인 리스너 시작 · 작업 폴더 ${WORKTREE}`);
  await say("🤖 큐레이션 승인 리스너가 켜졌어요. 요청 알림의 버튼이나 /add 명령을 처리할게요.");
  await poll();
}
