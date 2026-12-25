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
    cut("function find(", "function nick(") + cut("function noInfo(", "function row(") + cut("function meta(", "function pct(") + cut("function rosterText", '$("copy")') +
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
  assert.ok(HTML.includes('og:description" content="오늘 오후 8시 목소리 녹음 스팀게임, 오후 9시 30분 롤 내전. 실제 참여 신청과 팀 밸런스용 최고 티어, 포지션을 유비서가 취합해 드려요"'));
  for (const c of ["--bg:#F8F7FC", "--surface:#FFFFFF", "--line:#E8E4F3", "--text:#191825", "--sub:#5D5A72", "--indigo:#6366F1", "--violet:#7C5CFF", "--rose:#F43F5E", "color-scheme:light"]) assert.ok(HTML.includes(c), c);
  assert.doesNotMatch(HTML, /#111214|#181A1E|#22252A|color-scheme:dark/i);
  assert.match(HTML, /Pretendard/); assert.match(HTML, /tabular-nums/);
});

test("text colors keep 4.5:1 contrast", () => {
  const v = (n) => HTML.match(new RegExp("--" + n + ":(#[0-9A-F]{6})"))[1];
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const pairs = [["#FFFFFF", v("indigo-ink")]];
  pairs.push([v("amber-ink"), v("amber-soft")], [v("green-ink"), v("green-soft")]);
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

test("discord poll and this page are counted together", () => {
  assert.match(HTML, /STEP 1<\/i>디스코드 투표<\/b>하고 싶은 종목 투표, 여기 집계에 바로 합산</);
  assert.match(HTML, /STEP 2<\/i>지금 이 페이지<\/b><strong>실제 참여 신청<\/strong> 및 팀 밸런스용 최고 티어, 포지션 등록 \(클랜원, 45기 텟생, 지인 모두 참여 가능\)/);
  for (const t of ["참여 신청 및 티어 등록", "내 신청 수정 저장", "신청 취소", "실시간 참여 신청 현황", "종목별 명단 복사"]) assert.ok(HTML.includes(t), t);
  assert.ok(HTML.includes("디스코드 투표 + 사이트 실시간 통합 집계 (중복 자동 제외)"));
  assert.doesNotMatch(HTML, /디스코드 투표와 별개로/);
  assert.match(JS, /"디코 투표자 " \+ d\.total_discord_voters \+ "명 연동 중"/);
  assert.match(JS, /"디코 " \+ g\.discord_votes|디코 ' \+ g\.discord_votes/);
});

test("api contract", () => {
  assert.ok(JS.includes('"https://worker-production-06b8.up.railway.app"'));
  assert.ok(JS.includes('URL_BOARD = API + "/api/gamenight/2026-12-25", URL_VOTE = URL_BOARD + "/vote", URL_CHECK = URL_BOARD + "/check?nickname="'));
  assert.ok(JS.includes('LS = "gmi_gamenight_20261225"'));
  assert.ok(JS.includes("{ nickname: nick, member_type: radio(\"aff\"), availability: radio(\"avail\"), games: games }"));
});

test("five games with the ordered options, three member types, four time slots", () => {
  const { GAMES, AFF, AVAIL } = parts();
  assert.equal(GAMES.map((g) => g.id).join(), "lol,steam_voice,sudden,ow,pubg_demo");
  assert.equal(GAMES.map((g) => (g.tiers || []).length).join(), "11,0,9,9,8");
  assert.equal(GAMES.map((g) => g.pos.length).join(), "6,2,3,4,5");
  assert.equal(AFF.map((a) => a.join(":")).join(), "clan:클랜원,trainee:텟생,guest:지인");
  assert.equal(AVAIL.map((a) => a.join(":")).join(), "full:전체,early:앞타임 20:00~21:00,late:뒷타임 21:30부터,flex:유동적");
});

test("countdown before, during and after the event", () => {
  const { clockText } = parts();
  const at = (t) => [...clockText(Date.parse(t))];
  assert.deepEqual(at("2026-12-25T18:28:57+09:00"), ["시작까지", "01:31:03"]);
  assert.deepEqual(at("2026-12-25T19:59:59+09:00"), ["시작까지", "00:00:01"]);
  for (const t of ["2026-12-25T20:00:00+09:00", "2026-12-25T23:30:00+09:00", "2026-12-25T23:59:59+09:00"]) assert.deepEqual(at(t), ["오늘 일정", "진행 중"], t);
  assert.deepEqual(at("2026-12-26T00:00:00+09:00"), ["오늘 일정", "종료"]);
});

test("new schedule everywhere, no old times and no end time", () => {
  assert.equal(HTML.split("12/25(금) 20:00 목소리 녹음, 21:30 롤 내전").length - 1, 2);
  assert.ok(HTML.includes("신청했어요. 저녁에 만나요"));
  assert.doesNotMatch(HTML, /19:30|23:30|7시 30분|11시 30분|종료까지/);
  assert.doesNotMatch(JS, /schedule|starts_at|ends_at/, "server times are not shown");
});

test("copied roster is plain text that cannot ping, with poll voters too", () => {
  const a = { nickname: "@everyone", member_type: "trainee", source: "discord+tier", tier: "골드", main_pos: "탑", sub_pos: "정글", availability: "full", extra: "a\u00b7b#KR1", note: "" };
  const d = { nickname: "가나(Gana)", member_type: "clan", source: "discord", tier: "", main_pos: "", sub_pos: "", availability: "", extra: "", note: "" };
  const board = { total_participants: 2, position_summary: { lol: { "탑": 1, "정글": 0 } }, games: [
    { id: "lol", total_votes: 2, discord_votes: 2, web_only_votes: 0, applicants: [a, d] },
    { id: "steam_voice", total_votes: 1, discord_votes: 1, web_only_votes: 0, applicants: [d] },
    { id: "ow", total_votes: 0, discord_votes: 0, web_only_votes: 0, applicants: [] }] };
  const text = parts({ board, tab: "all" }).rosterText();
  assert.match(text, /\[롤 내전\] 2명 \(디코 2 \/ 웹 추가 0\)\n탑 1\n1\. \uff20everyone \(텟생\) \| 디코 \+ 티어 \| 골드 \| 탑 \(부 정글\) \| 전체 \| a b#KR1\n2\. 가나\(Gana\) \(클랜원\) \| 티어 미입력 \(디코 투표\)\n/);
  assert.match(text, /\[목소리 녹음 스팀게임\] 1명 \(디코 1 \/ 웹 추가 0\)\n1\. 가나\(Gana\) \(클랜원\) \| 마이크 미입력 \(디코 투표\)\n/);
  assert.match(text, /\[옵치 내전\] 0명 \(디코 0 \/ 웹 추가 0\)$/);
  assert.doesNotMatch(text, /[@\u00b7]/);
  assert.doesNotMatch(parts({ board, tab: "lol" }).rosterText(), /옵치/);
});

/* 페이지 스크립트를 가짜 화면에서 그대로 돌린다 */
const CHECK = { matched_discord: true, display_name: "45기 가나", discord_games: ["ow"], discord_game_labels: ["옵치 내전"], has_web_entry: false, web_games: [] };
const BOARD = { total_participants: 1, position_summary: {}, participants: [], discord_sync: { ok: true, total_discord_voters: 1 },
  games: ["lol", "steam_voice", "sudden", "ow", "pubg_demo"].map((id) => ({ id, rank: 1, pct: 0, votes: 0, total_votes: 0, discord_votes: 0, web_only_votes: 0, applicants: [] })) };
function page(respond) {
  const els = {}, sent = [], timers = [];
  const el = (id) => els[id] || (els[id] = { id, value: "", hidden: false, innerHTML: "", textContent: "", className: "", dataset: {}, on: {}, children: [], lastChild: {}, classList: { toggle() {} }, checked: false,
    setAttribute(k, v) { this[k] = v; }, addEventListener(t, f) { this.on[t] = f; }, focus() {}, scrollIntoView() { this.seen = true; }, querySelector: () => el(id + "-q") });
  const done = ["lol", "steam_voice", "sudden", "ow", "pubg_demo"].map((id) => Object.assign(el("done-" + id), { hidden: true, dataset: { done: id } }));
  const radios = { aff: "clan", avail: "full", "p-ow": "플렉스", "p-lol": "탑" };
  const document = { hidden: false, activeElement: null, getElementById: el, addEventListener() {},
    querySelectorAll: (q) => (q === "[data-done]" ? done : []),
    querySelector: (q) => { const m = q.match(/name="([^"]+)"\]:checked/); return m ? (radios[m[1]] ? { value: radios[m[1]] } : null) : el(q); } };
  const fetch = (url, o) => {
    sent.push({ url, method: o.method, body: o.body && JSON.parse(o.body) });
    const [status, json] = respond(url, o.body && JSON.parse(o.body), sent);
    return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(json) });
  };
  const store = {};
  vm.runInNewContext(JS, { document, fetch, location: { hostname: "x", search: "" }, URLSearchParams, AbortController, localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } },
    setTimeout: (f, ms) => { timers.push([f, ms]); return timers.length; }, clearTimeout: (n) => { if (timers[n - 1]) timers[n - 1][0] = () => {}; }, setInterval() {}, navigator: {} });
  const settle = () => new Promise((ok) => setImmediate(() => setImmediate(ok)));
  return { el, sent, settle, store, wait: (ms) => { timers.filter((t) => t[1] === ms).forEach((t) => { t[0](); t[0] = () => {}; }); return settle(); },
    type: (v) => { el("nick").value = v; el("nick").on.input.call(el("nick")); }, open: (id) => el("games").on.click({ target: { closest: (q) => (q === ".game-t" ? { parentNode: { dataset: { game: id } } } : null) } }) };
}

test("nickname check shows the warning and the badge, and clears them", async () => {
  const p = page((url) => (url.includes("/check") ? [200, CHECK] : [200, BOARD]));
  p.type("가나");
  assert.ok(!p.sent.some((s) => s.url.includes("/check")), "debounced");
  await p.wait(400);
  assert.ok(p.sent.some((s) => s.url.endsWith("/check?nickname=" + encodeURIComponent("가나"))));
  assert.equal(p.el("dup").hidden, false);
  assert.equal(p.el("dup").innerHTML.replace(/<\/b>/, " ").replace(/<b>/, ""), "이미 디스코드 투표에서 [옵치 내전]에 투표하셨어요! 같은 종목은 사이트에서 두 번 투표할 수 없고, 디코 투표와 1표로 합산됩니다. 티어와 포지션만 추가로 적으시려면 아래에서 입력해 주세요!");
  assert.equal(p.el("done-ow").hidden, false); assert.equal(p.el("done-lol").hidden, true);
  assert.match(JS, /data-done="' \+ g\.id \+ '" hidden>디코 투표 완료</);
  p.type("가나다");
  assert.equal(p.el("dup").hidden, true); assert.equal(p.el("done-ow").hidden, true);
});

test("409 shows the block box, one click saves tier only, later edits do not ask again", async () => {
  const p = page((url, body) => {
    if (url.includes("/check")) return [200, CHECK];
    if (!body) return [200, BOARD];
    if (!body.tier_only) return [409, { error: "already_voted_discord", message: "m", duplicate_games: ["ow"], duplicate_game_labels: ["옵치 내전"], discord_games: ["ow"], discord_game_labels: ["옵치 내전"] }];
    return [200, { ok: true, updated: false, nickname: "가나", edit_token: "tok", duplicate_games: ["ow"], board: BOARD }];
  });
  await p.settle();
  assert.equal(p.el("sync").textContent, "디코 투표자 1명 연동 중");
  p.type("가나"); p.open("ow"); p.el("t-ow").value = "골드";
  p.el("form").on.submit({ preventDefault() {} }); await p.settle();
  assert.equal(p.el("block").hidden, false); assert.ok(p.el("block").seen);
  assert.match(p.el("blockText").innerHTML, /\[옵치 내전\]에 투표하셨어요!.*저장하지 않았어요/);
  assert.equal(p.el("done-ow").hidden, false); assert.deepEqual(Object.keys(p.store), []);
  assert.ok(HTML.includes('id="tierOnly" type="button">디코 투표 유지 + 티어, 포지션만 추가 등록</button>'));
  p.el("tierOnly").on.click(); await p.settle();
  const posts = () => p.sent.filter((s) => s.method === "POST").map((s) => s.body);
  assert.equal(posts()[1].tier_only, true); assert.equal(posts()[1].games.ow.tier, "골드");
  assert.equal(p.el("block").hidden, true);
  assert.equal(p.el("msg").textContent, "디코 투표는 그대로 유지되고, 티어와 포지션 정보만 추가 등록됐어요!");
  p.el("form").on.submit({ preventDefault() {} }); await p.settle();
  assert.equal(posts()[2].tier_only, true); assert.equal(posts()[2].edit_token, "tok");
});

test("three source badges and the missing tier label", () => {
  assert.ok(JS.includes('[["discord", "디코 투표", "s-discord"], ["web", "웹 신청", "s-web"], ["discord+tier", "디코 + 티어", "s-both"]]'));
  const { noInfo } = parts();
  assert.equal(noInfo({ tiers: ["골드"] }), "티어 미입력 (디코 투표)"); assert.equal(noInfo({}), "마이크 미입력 (디코 투표)");
});

test("user text is escaped before it reaches the page", () => {
  const ctx = vm.createContext({});
  vm.runInContext(cut("var esc", "var keyOf") + ";this.esc = esc;", ctx);
  assert.equal(ctx.esc(`<img src="x">'&`), "&#60;img src=&#34;x&#34;&#62;&#39;&#38;");
});
