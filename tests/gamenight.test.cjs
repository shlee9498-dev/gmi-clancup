"use strict";
// 게임 나이트 참여 신청 페이지 — 문구 규칙 · 서버와 같은 선택지 · 시계 · 명단 복사 글
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const HTML = fs.readFileSync(path.resolve(__dirname, "..", "gamenight.html"), "utf8").replace(/\r\n/g, "\n");
const JS = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
const cut = (a, b) => { const i = JS.indexOf(a), j = JS.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return JS.slice(i, j); };

function parts(extra) {
  const ctx = vm.createContext({ ...extra });
  vm.runInContext(cut("var START", "var LS") + cut("var AFF", "var TIER_CLASS") + cut("var label", "var board") +
    cut("function find(", "function nick(") + cut("function meta(", "function pct(") + cut("function rosterText", '$("copy")') +
    cut("function two(", "function tick(") + ";this.GAMES = GAMES; this.AFF = AFF; this.AVAIL = AVAIL;", ctx);
  return ctx;
}

test("page script parses", () => { new vm.Script(JS); });

test("no middle dots or emoji in copy, page wash is the only gradient", () => {
  const visible = HTML.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(visible, /[\u00b7\u30fb\u318d]|&middot;/);
  assert.equal(visible.match(/gradient\(/g).length, visible.match(/^  background:.*$/m)[0].match(/gradient\(/g).length);
  assert.doesNotMatch(visible, /\p{Extended_Pictographic}/u);
});

test("link preview and theme", () => {
  assert.ok(HTML.includes("<title>GmI 크리스마스 게임 나이트 | 참여 신청 및 티어, 포지션 취합</title>"));
  assert.ok(HTML.includes('og:title" content="GmI 크리스마스 게임 나이트 참여 신청 및 티어, 포지션 취합"'));
  assert.ok(HTML.includes('og:description" content="오늘 오후 7시 30분 ~ 11시 30분 실제 참여 신청과 팀 밸런스용 최고 티어, 포지션을 유비서가 취합해 드려요"'));
  for (const c of ["--bg:#F8F7FC", "--surface:#FFFFFF", "--line:#E8E4F3", "--text:#191825", "--sub:#5D5A72", "--indigo:#6366F1", "--violet:#7C5CFF", "--rose:#F43F5E", "color-scheme:light"]) assert.ok(HTML.includes(c), c);
  assert.doesNotMatch(HTML, /#111214|#181A1E|#22252A|color-scheme:dark/i);
  assert.match(HTML, /Pretendard/); assert.match(HTML, /tabular-nums/);
});

test("text colors keep 4.5:1 contrast", () => {
  const v = (n) => HTML.match(new RegExp("--" + n + ":(#[0-9A-F]{6})"))[1];
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const pairs = [["#FFFFFF", v("indigo-ink")]];
  for (const bg of ["bg", "surface", "soft", "indigo-soft", "rose-soft"]) for (const fg of ["text", "sub", "indigo-ink", "rose-ink"]) pairs.push([v(fg), v(bg)]);
  for (const m of HTML.matchAll(/\.t-[a-z]+\{background:(#\w{6});color:(#\w{6})\}/g)) pairs.push([m[2], m[1]]);
  assert.ok(pairs.length > 25);
  for (const [a, b] of pairs) assert.ok(ratio(a, b) >= 4.5, `${a} on ${b} ${ratio(a, b).toFixed(2)}`);
});

test("yubiseo portrait is a light square webp", () => {
  const src = HTML.match(/<img class="face" src="([^"]+)" width="360" height="360"/)[1];
  const b = fs.readFileSync(path.resolve(__dirname, "..", src));
  assert.equal(src, "assets/yubiseo-christmas.webp");
  assert.equal(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12), "RIFFWEBP");
  assert.ok(b.length > 5000 && b.length <= 80 * 1024, String(b.length));
});

test("discord poll and this page have separate roles", () => {
  assert.match(HTML, /STEP 1<\/i>디스코드 투표<\/b>하고 싶은 종목 투표</);
  assert.match(HTML, /STEP 2<\/i>지금 이 페이지<\/b><strong>실제 참여 신청<\/strong> 및 팀 밸런스용 최고 티어, 포지션 등록 \(클랜원, 45기 텟생, 지인 모두 참여 가능\)/);
  for (const t of ["참여 신청 및 티어 등록", "내 신청 수정 저장", "신청 취소", "실시간 참여 신청 현황", "종목별 명단 복사"]) assert.ok(HTML.includes(t), t);
  assert.doesNotMatch(JS, /투표|표<\/span>/);
});

test("api contract is unchanged", () => {
  assert.ok(JS.includes('"https://worker-production-06b8.up.railway.app"'));
  assert.ok(JS.includes('URL_BOARD = API + "/api/gamenight/2026-12-25", URL_VOTE = URL_BOARD + "/vote"'));
  assert.ok(JS.includes('LS = "gmi_gamenight_20261225"'));
  assert.ok(JS.includes("{ nickname: nick, member_type: radio(\"aff\"), availability: radio(\"avail\"), games: games }"));
});

test("five games with the ordered options, three member types, four time slots", () => {
  const { GAMES, AFF, AVAIL } = parts();
  assert.equal(GAMES.map((g) => g.id).join(), "lol,steam_voice,sudden,ow,pubg_demo");
  assert.equal(GAMES.map((g) => (g.tiers || []).length).join(), "11,0,9,9,8");
  assert.equal(GAMES.map((g) => g.pos.length).join(), "6,2,3,4,5");
  assert.equal(AFF.map((a) => a.join(":")).join(), "clan:클랜원,trainee:텟생,guest:지인");
  assert.equal(AVAIL.map((a) => a[0]).join(), "full,early,late,flex");
});

test("countdown before, during and after the event", () => {
  const { clockText } = parts();
  const at = (t) => [...clockText(Date.parse(t))];
  assert.deepEqual(at("2026-12-25T18:28:57+09:00"), ["시작까지", "01:01:03"]);
  assert.deepEqual(at("2026-12-25T19:30:00+09:00"), ["진행 중, 종료까지", "04:00:00"]);
  assert.deepEqual(at("2026-12-25T23:30:00+09:00"), ["오늘 일정", "종료"]);
});

test("copied roster is plain text that cannot ping", () => {
  const a = { nickname: "@everyone", member_type: "trainee", tier: "골드", main_pos: "탑", sub_pos: "정글", availability: "full", extra: "a\u00b7b#KR1", note: "" };
  const board = { total_participants: 1, position_summary: { lol: { "탑": 1, "정글": 0 } }, games: [{ id: "lol", votes: 1, applicants: [a] }, { id: "ow", votes: 0, applicants: [] }] };
  const text = parts({ board, tab: "all" }).rosterText();
  assert.match(text, /\[롤 내전\] 1명\n탑 1\n1\. \uff20everyone \(텟생\) \| 골드 \| 탑 \(부 정글\) \| 전체 \| a b#KR1/);
  assert.match(text, /\[옵치 내전\] 0명$/);
  assert.doesNotMatch(text, /[@\u00b7]/);
  assert.doesNotMatch(parts({ board, tab: "lol" }).rosterText(), /옵치/);
});

test("user text is escaped before it reaches the page", () => {
  const ctx = vm.createContext({});
  vm.runInContext(cut("var esc", "var keyOf") + ";this.esc = esc;", ctx);
  assert.equal(ctx.esc(`<img src="x">'&`), "&#60;img src=&#34;x&#34;&#62;&#39;&#38;");
});
