"use strict";
// 게임 나이트 투표 페이지 — 문구 규칙 · 서버와 같은 선택지 · 시계 · 명단 복사 글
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

test("no middle dots, gradients or emoji in copy", () => {
  const visible = HTML.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(visible, /[\u00b7\u30fb\u318d]|&middot;/);
  assert.doesNotMatch(visible, /gradient\(/);
  assert.doesNotMatch(visible, /\p{Extended_Pictographic}/u);
});

test("link preview and theme", () => {
  assert.ok(HTML.includes('og:title" content="GmI GAME NIGHT 12/25 5종목 내전 투표"'));
  assert.ok(HTML.includes('og:description" content="오늘 오후 7시 30분 ~ 11시 30분 롤, 스팀게임, 서든, 옵치, 배그 폭파모드 다중 투표 및 티어, 포지션 등록"'));
  for (const c of ["#111214", "#181A1E", "#22252A", "#FF4655"]) assert.ok(HTML.includes(c), c);
  assert.match(HTML, /Pretendard/); assert.match(HTML, /tabular-nums/);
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
