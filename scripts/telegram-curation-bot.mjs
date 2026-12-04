/**
 * 텔레그램 큐레이션 승인 리스너 — 운영자 PC에서 켜 둔다: npm run curation:bot
 *
 * 유저가 메인 [큐레이션 요청하기]로 상품 링크를 보내면 /api/curation-request가 운영자 텔레그램에
 * [✅ 승인 및 등록] · [❌ 반려] 버튼이 달린 알림을 보낸다. 이 리스너가 Long Polling(getUpdates)으로 버튼을 받아
 *   승인 → 상품 페이지에서 상품명·브랜드·KRW 정가·옵션·대표 사진 추출 → data/curatedItems.ts에 추가
 *        → npm test · npm run build → git commit · push(main) → Vercel 운영 배포 → 완료 회신
 *   반려 → 버튼 제거 후 회신
 *   /add 상품명 | 가격 | URL → 추출 없이 같은 방식으로 등록 (자동 추출이 막힌 쇼핑몰용)
 *
 * - TELEGRAM_CHAT_ID 채팅(운영자 본인)의 버튼·명령만 처리한다. 토큰·채팅 ID는 환경변수 또는 .env.local
 * - 작업은 별도 git worktree(기본 ../mogiving-curation-bot, CURATION_BOT_DIR로 변경)에서 origin/main 기준으로 한다.
 *   지금 작업 중인 폴더·브랜치는 건드리지 않는다
 * - 상품 페이지는 한 번만 연다. 막히면 재시도하지 않고 /add 형식을 안내한다
 *
 * 점검용 (텔레그램 없이):
 *   npm run curation:bot -- --dry-run <상품 URL>   추출 결과와 들어갈 코드만 출력 (파일·git 없음)
 *   npm run curation:bot -- --check [상품 URL]     작업 폴더에서 등록 → npm test → npm run build까지 하고 되돌림 (커밋·푸시 안 함)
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
const { buildItemSource, extractProduct, findRegisteredUrl, guessCategory, insertItem, nextCuratedId, parseAddCommand } = m6;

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

/* ---------------------------- 명령 실행 (git·npm) ---------------------------- */

function run(cmd, args, { cwd = WORKTREE, shell = false } = {}) {
  return new Promise((resolvePromise) => {
    const child = spawn(cmd, args, { cwd, shell, windowsHide: true, env: { ...process.env, FORCE_COLOR: "0", NEXT_TELEMETRY_DISABLED: "1" } });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", (e) => resolvePromise({ code: -1, out: String(e) }));
    child.on("close", (code) => resolvePromise({ code, out }));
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

/** 대표 사진을 한 번 받아 흰 배경 800x800 JPG로 저장. 실패하면 undefined (이모지 썸네일로 등록) */
async function saveImage(imageUrl, id) {
  if (!imageUrl) return undefined;
  try {
    const u = new URL(imageUrl);
    if (!isPublicHttpUrl(u)) return undefined;
    const res = await fetch(u, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS), headers: { "User-Agent": "Mozilla/5.0", Accept: "image/*" } });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\//.test(type)) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return undefined;

    const dir = join(WORKTREE, IMAGE_DIR);
    mkdirSync(dir, { recursive: true });
    const tmp = join(tmpdir(), `mogiving-curation-${id}-${Date.now()}`);
    writeFileSync(tmp, buf);
    const jpg = join(dir, `${id}.jpg`);
    const processed = await run(PYTHON, ["-I", join(REPO, "scripts", "curation", "process_image.py"), tmp, jpg], { cwd: REPO });
    if (processed.code === 0 && existsSync(jpg)) {
      rmSync(tmp, { force: true });
      return `/images/curated/${id}.jpg`;
    }
    // Python(Pillow)이 없으면 원본 그대로
    log("사진 정리 실패, 원본 사용", processed.out.trim().slice(0, 200));
    const ext = /png/.test(type) ? "png" : /webp/.test(type) ? "webp" : /jpe?g/.test(type) ? "jpg" : null;
    if (!ext) return undefined;
    copyFileSync(tmp, join(dir, `${id}.${ext}`));
    rmSync(tmp, { force: true });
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
async function register(product, { note, imageSourceUrl, publish = true }) {
  await syncWorktree();
  const dataPath = join(WORKTREE, DATA_FILE);
  const source = readFileSync(dataPath, "utf8");
  const existing = findRegisteredUrl(source, product.url);
  if (existing) return { duplicate: existing };

  const id = nextCuratedId(source, readFileSync(join(WORKTREE, LEGACY_FILE), "utf8"));
  const category = guessCategory(product);
  const imageUrl = await saveImage(imageSourceUrl ?? product.imageUrl, id);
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
    await say(`❌ 자동 추출 실패 — 아래 형식으로 답장해 주시면 바로 등록할게요:\n${ADD_HELP}`, messageId);
    await setButtons(messageId, [[{ text: "❌ 반려", callback_data: `reject_curation:${request.id}` }]]);
    return;
  }
  await finishRegister(product, { note: `${today()} 텔레그램 승인으로 자동 등록 (요청 ID ${request.id})`, replyTo: messageId, retryButtons: requestButtons(request.id) });
}

async function finishRegister(product, { note, replyTo, retryButtons, imageSourceUrl }) {
  try {
    const r = await register(product, { note, imageSourceUrl });
    if (r.duplicate) {
      await say(`ℹ️ 이미 큐레이션에 있는 상품이에요 (${r.duplicate}). 등록하지 않았어요.`, replyTo);
      return;
    }
    log("등록 완료", r.id, product.name);
    await say(doneMessage(product, r), replyTo);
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
  if (action.action === "approve") await approve(cb, request);
  else await reject(cb);
}

async function handleMessage(msg) {
  if (!msg.text || !fromOwner(msg.chat?.id, msg.from?.id)) return;
  if (/^\/add(@\w+)?(\s|$)/i.test(msg.text)) await addCommand(msg);
  else if (/^\/(start|help)(@\w+)?$/i.test(msg.text.trim()))
    await say(`큐레이션 승인 리스너가 켜져 있어요.\n- 요청 알림의 [✅ 승인 및 등록] / [❌ 반려]\n- 수동 등록: ${ADD_HELP}`, msg.message_id);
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

const args = process.argv.slice(2);
if (args[0] === "--check") {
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
