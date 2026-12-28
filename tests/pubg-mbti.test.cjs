"use strict";
// 배그 MBTI v6: 도발장, 반사신경 나이, 서열방, 나이대 순위, 문구 규칙, 32결과(16유형 x A/B) 도달, 점수, 보기 섞기, 마스코트, 선수 사진, 전환 링크
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const HTML = fs.readFileSync(path.join(ROOT, "pubg-mbti.html"), "utf8").replace(/\r\n/g, "\n");
const JS = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
const P = vm.createContext({ URLSearchParams });
vm.runInContext(JS.slice(JS.indexOf("/* DATA"), JS.indexOf("/* UI */")), P);
const D = JSON.parse(vm.runInContext("JSON.stringify(D)", P));
const CODES = ["C", "F"].flatMap((a) => ["A", "S"].flatMap((b) => ["B", "I"].flatMap((c) => ["R", "K"].map((d) => a + b + c + d))));

test("page script parses", () => { new vm.Script(JS); });

test("banned copy never appears anywhere in the file", () => {
  assert.doesNotMatch(HTML, /[\u00b7\u2022\u30fb\u318d\u2027\u2219\u22c5\uff65]|&middot;|&bull;|&#183;/);
  for (const w of ["회비", "무료", "조건 없", "조건없", "서바이버", "30초"]) assert.ok(!HTML.includes(w), w);
  // 이모지는 오너가 정한 도발장, 서열방 문구에만 쓴다
  assert.deepEqual([...new Set(HTML.match(/\p{Emoji_Presentation}/gu))].sort(), [..."⚡👑💀🔥🚗🤝😭"].sort());
});

test("no question count or duration hints", () => {
  assert.doesNotMatch(HTML, /\d+\s*문항|총\s*\d+\s*(문항|개|문제)|\d+\s*개\s*(의\s*)?질문|질문\s*\d|Q\s*\d+\s*\/|\b\d+\s*\/\s*18\b|\b1분\b|aria-value/);
  // 0.13초(대상혁 반응속도)는 허용, 30초 / 1분 같은 소요시간 힌트는 금지
  const TIME = /(?<![\d.])[36]0\s*초|(?<![\d.])1\s*분/;
  assert.doesNotMatch(HTML, TIME); assert.doesNotMatch("0.13초", TIME); assert.match("30초", TIME); assert.match("1분", TIME); assert.ok(HTML.includes("0.13초"));
  assert.doesNotMatch(JS, /S\.qi \+ 1\)? ?\+ ?["']/);
});

test("conversion links and clan copy", () => {
  for (const u of ["https://mriacademy.gg/?utm_source=mbti_test&amp;utm_medium=viral", "https://www.youtube.com/@MRIacademy-w6v/join", "https://discord.gg/YfZD8d22wJ"]) assert.equal(HTML.split(`href="${u}"`).length, 2, u);
  assert.ok(D.cta.clanDesc.startsWith("가입비 없음! 필요한 건 인성과 게임 열정뿐!"));
});

test("reaction tiers, average, aim bonus", () => {
  const want = [[90, 0], [150, 0], [151, 1], [185, 1], [186, 2], [225, 2], [226, 3], [270, 3], [271, 4], [5000, 4], [20000, 4]];
  for (const [ms, i] of want) assert.equal(P.tierOf(ms).id, "tier_" + (i + 1), String(ms));
  assert.equal(P.average([180, 190, 201]), 190);
  assert.deepEqual([150, 151, 185, 186, 225, 226, 270, 271].map(P.aimBonus), [38, 30, 30, 22, 22, 14, 14, 8]);
});

test("data is complete", () => {
  assert.equal(D.questions.length, 18);
  for (const q of D.questions) { assert.equal(q.options.length, 4); assert.ok(q.situation && q.prompt); }
  assert.deepEqual(Object.keys(D.types).sort(), [...CODES].sort());
  assert.equal(D.radarAxes.length, 6);
  for (const [c, t] of Object.entries(D.types)) {
    for (const k of ["title", "summary", "subtypeA", "subtypeB", "muriTip"]) assert.ok(t[k], c + " " + k);
    assert.equal(t.koreanAxes.split(" / ").length, 4); assert.ok(D.types[t.bestMatch], c);
    const s = P.shareText(c, "A", 187); assert.ok(s.includes(c + "-A") && s.includes("187ms") && s.endsWith("https://kill.mriacademy.gg/pubg-mbti.html"));
  }
  assert.equal(new Set(Object.values(D.types).map((t) => t.pro.name)).size, 16);
});

test("all 32 results are reachable by real answers", () => {
  const seen = new Set(); let x = 20261228;
  const rnd = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 16) & 3;
  for (let n = 0; n < 60000 && seen.size < 32; n++) { const r = P.judge(D.questions.map(rnd), [140, 210, 300][n % 3]); seen.add(r.code + r.sub); }
  assert.equal(seen.size, 32);
});

test("subtype follows answers plus reaction speed, ties go to A", () => {
  const net = (a, ms) => D.questions.reduce((s, q, i) => s + (q.options[a[i]].subtype.A || 0) - (q.options[a[i]].subtype.B || 0), (ms >= 235) - (ms <= 185));
  let x = 7;
  for (let n = 0; n < 3000; n++) { const a = D.questions.map(() => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 16) & 3), ms = [170, 200, 250][n % 3]; assert.equal(P.judge(a, ms).sub, net(a, ms) >= 0 ? "A" : "B"); }
});

test("radar stays in 25 to 98, keeps contrast, order matches scores", () => {
  let x = 99, flat = 0;
  for (let n = 0; n < 3000; n++) {
    const r = P.judge(D.questions.map(() => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 16) & 3), 200), v = r.order.map((k) => r.radar[k]);
    assert.equal(v.length, 6); assert.ok(v.every((s) => s >= 25 && s <= 98));
    for (let i = 1; i < 6; i++) assert.ok(v[i - 1] >= v[i]);
    if (v[1] === 98) flat++;
  }
  assert.ok(flat < 60, "saturated " + flat);
});

test("every pro has a square photo file", () => {
  assert.deepEqual(fs.readdirSync(path.join(ROOT, "assets/pros")).sort(), CODES.map((c) => P.proOf(c).slug + ".webp").sort());
  for (const c of CODES) { const b = fs.readFileSync(path.join(ROOT, "assets/pros", P.proOf(c).slug + ".webp")); assert.equal(b.toString("latin1", 8, 12), "WEBP"); assert.ok(b.length > 5000 && b.length < 80000); }
  assert.ok(JS.includes("사진 출처: Liquipedia PUBG Esports"));
});

test("every type has its animal and a small transparent square mascot", () => {
  const want = { CABR: "사자", CABK: "늑대", CAIR: "호랑이", CAIK: "상어", CSBR: "곰", CSBK: "독수리", CSIR: "도베르만", CSIK: "설표", FABR: "매", FABK: "치타", FAIR: "여우", FAIK: "흑표범", FSBR: "올빼미", FSBK: "까마귀", FSIR: "카피바라", FSIK: "턱시도 냥이" };
  assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(ANIMAL)", P)), want);
  assert.deepEqual(fs.readdirSync(path.join(ROOT, "assets/mascots")).sort(), CODES.map((c) => c.toLowerCase() + ".png").sort());
  for (const c of CODES) {
    const b = fs.readFileSync(path.join(ROOT, "assets/mascots", c.toLowerCase() + ".png")), w = b.readUInt32BE(16);
    assert.equal(b.toString("latin1", 1, 4), "PNG"); assert.equal(w, b.readUInt32BE(20)); assert.ok(w >= 380 && w <= 512, c + " " + w);
    assert.ok(b.includes("tRNS") || b[25] === 6, c + " alpha"); assert.ok(b.length < 120000, c);
    assert.ok(P.shareText(c, "A", 187).includes(want[c] + "형"));
  }
});

test("options are dealt by Fisher-Yates: fair, complete, and always pressing the top never locks one type", () => {
  const n = 24000, seen = {}, box = vm.createContext({}); let x = 4242;
  vm.runInContext(JS.slice(JS.indexOf("/* DATA"), JS.indexOf("/* UI */")), box);
  box.rnd = () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  vm.runInContext("Math.random = rnd", box);
  for (let i = 0; i < n; i++) { const s = box.shuffle(4).join(""); seen[s] = (seen[s] || 0) + 1; }
  assert.equal(Object.keys(seen).length, 24);
  for (const [k, v] of Object.entries(seen)) { assert.equal([...k].sort().join(""), "0123"); assert.ok(Math.abs(v - n / 24) < 160, k + " " + v); }
  const types = new Set();
  for (let i = 0; i < 20; i++) { const d = box.deal(); assert.equal(d.length, 18); types.add(box.judge(d.map((o) => o[0]), 200).code); }
  assert.ok(types.size >= 4, [...types].join());
  assert.match(JS, /function startQuiz\(\) \{ S\.ans = \[\]; S\.deck = deal\(\);/);
});

test("lesson headline names the lowest axis with its exact score", () => {
  let x = 5;
  for (let n = 0; n < 2000; n++) {
    const r = P.judge(D.questions.map(() => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 16) & 3), 200), low = Math.min(...Object.values(r.radar));
    const m = P.weakLine(r).match(/^내 최약점 '(.+) (\d+)점', 이무리 1:1 정밀 진단으로 바로 끌어올리기$/);
    assert.equal(+m[2], low); assert.equal(r.radar[D.radarAxes.find((a) => a.label === m[1]).key], low);
  }
  const tie = P.judge(D.questions.map(() => 0), 200); assert.equal(P.weakLine(tie), P.weakLine(P.judge(D.questions.map(() => 0), 200)));
});

test("MRI ACADEMY is the brand, GmI stays on the clan card only", () => {
  assert.match(HTML, /<header class="wrap mast" id="mast"><b>MRI ACADEMY<\/b><span class="scan">MRI SCAN<\/span><\/header>/);
  assert.ok(HTML.includes("--mri:#4F46E5") && HTML.includes('og:site_name" content="MRI ACADEMY"') && HTML.includes("pubg-mbti-og.png?v=52"));
  assert.equal(JS.split('txt("MRI ACADEMY"').length, 3); assert.ok(JS.includes('txt("MRI SCAN"'));
  const rest = HTML.replace(/<h3>GmI 클랜 46기<\/h3>[\s\S]*?<\/a>/, "").replace(/"cta":\{[^\n]*/, "");
  assert.ok(!rest.includes("GmI")); assert.ok(HTML.includes('id="redo" type="button">반응속도만 다시 재기<'));
});

test("measurement path: pointerdown, rAF, performance.now, false start and 130ms guard", () => {
  assert.match(JS, /requestAnimationFrame\(function \(\) \{ setPad\("go"[^}]*t0 = performance\.now\(\)/);
  assert.ok(JS.includes('pad.addEventListener("pointerdown", press)'));
  assert.doesNotMatch(JS, /pad\.onclick|pad\.addEventListener\("click"/);
  assert.ok(JS.includes("1500 + Math.random() * 2500") && JS.includes("HUMAN_MIN = 130") && JS.includes("if (ms < HUMAN_MIN) return guess()"));
  assert.doesNotMatch(HTML.match(/#pad\{[^}]*\}/)[0], /transition/);
});

test("first screen is the reaction pad and its first press starts round one", () => {
  const home = HTML.match(/<section id="s-home">[\s\S]*?<\/section>/)[0];
  assert.equal(home.split("<button").length, 2);
  for (const w of ['id="pad"', 'id="rounds"', "여기를 터치하면 바로 시작!", "빨간 화면에서 기다렸다가 초록불 뜨면 툭!", "모바일 터치는 PC 마우스보다", "대상혁(0.13초) 기준 130ms 미만은 예측 터치로 보고 한 번 더 재검수해요", ">다시 재기</b>"]) assert.ok(home.includes(w), w);
  assert.ok(JS.includes('if (st === "idle") return arm();'));
});

test("big type code cannot get a bar beside it", () => {
  assert.match(HTML, /@media \(hover:none\) and \(pointer:coarse\)\{html\{scrollbar-width:none\}html::-webkit-scrollbar\{display:none/);
  assert.match(HTML, /\.hero\{user-select:none;-webkit-user-select:none;caret-color:transparent\}\n\.hero \*\{outline:none\}/);
  assert.match(HTML, /#r-code\{[^}]*padding-right:\.08em;overflow:visible;font-size:clamp\(/);
});

test("option cards keep one box model in every state", () => {
  const css = HTML.match(/<style>([\s\S]*?)<\/style>/)[1];
  const base = css.match(/\.opt-btn\{([^}]*)\}/)[1];
  for (const p of ["display:block", "width:100%", "margin:0", "box-sizing:border-box", "border:1.5px solid #DDDAD0", "appearance:none", "outline:none", "text-align:left"]) assert.ok(base.includes(p), p);
  for (const m of css.matchAll(/\.opt-btn[.:][^{]*\{([^}]*)\}/g)) assert.doesNotMatch(m[1], /border(-width)?:|transform|width:|margin|padding/);
  assert.doesNotMatch(css, /\.opt-btn:(focus|active)[{,]/);
  assert.match(JS, /function turn\(rev\) \{\n {2}dropFocus\(\);/);
});

test("age rank wording: commas, small and large crowds, share text", () => {
  const k = (age_group, rank, age_total, top_percent) => ({ age_group, rank, age_total, top_percent });
  assert.equal(P.rankBadge(k("30s", 1, 3, 33.3)), "30대 중 1위 (총 3명 참여 중)");
  assert.equal(P.rankSub(k("30s", 5, 5, 100)), "총 5명 참여 중");
  assert.equal(P.rankSub(k("30s", 1, 6, 16.7)), "총 6명 중 상위 16.7%");
  assert.equal(P.rankBadge(k("30s", 14, 1284, 1.1)), "30대 중 14위 (총 1,284명, 상위 1.1%)");
  assert.equal(P.rankBig(k("40p", 9643, 12480, 77.3)), "40대 이상 중 9,643위");
  assert.equal(P.rankSub(k("20s", 1, 12480, 0)), "총 12,480명 중 상위 0.1%");
  assert.ok(P.shareText("CABR", "A", 187, k("30s", 14, 1284, 1.1)).includes("반응속도는 187ms로 30대 중 14위, 닮은 프로는"));
  assert.ok(P.shareText("CABR", "A", 187).includes("반응속도는 187ms, 닮은 프로는"));
});

test("only human times go to the ranking: 129 out, 130 in", () => {
  assert.equal(P.rankable([129, 300, 300]), false); assert.equal(P.rankable([130, 130, 130]), true);
  assert.equal(P.rankable([2000, 1250, 1250]), true); assert.equal(P.rankable([2001, 200, 200]), false);
  assert.equal(P.rankable([1600, 1600, 1600]), false); assert.equal(P.rankable([200, 200]), false);
});

test("a guessed tap shows the 0.13 second proof card and keeps earlier rounds", () => {
  const g = JS.match(/function guess\(\) \{.*\}/)[0];
  assert.ok(g.includes('setPad("guess", "대상혁도 0.13초(130ms)입니다", "130ms 미만은 인간 한계 초과라 예측 터치 의심으로 한 번 더 재검수합니다! 초록불 보고 진짜 실력으로 다시 툭!")'));
  assert.doesNotMatch(g, /S\.rounds/); assert.ok(JS.includes('st === "guess" ||'));
  const b = fs.readFileSync(path.join(ROOT, "assets/faker-013s.webp"));
  assert.equal(b.toString("latin1", 8, 12), "WEBP"); assert.ok(b.length > 5000 && b.length <= 80 * 1024);
  assert.equal(HTML.split('src="assets/faker-013s.webp"').length, 2);
});

test("ranking call sends only the anonymous id, age band, times and device, with a public key", () => {
  assert.deepEqual([...new Set(JS.match(/\bp_[a-z0-9_]+(?=:)/g))].sort(), ["p_age_group", "p_device_type", "p_mascot", "p_mbti_code", "p_room_code", "p_session_id", "p_t1", "p_t2", "p_t3"]);
  assert.doesNotMatch(HTML, /service_role|sb_secret|eyJ[A-Za-z0-9_-]{10}|sbp_/); assert.equal(HTML.match(/sb_publishable_/g).length, 1);
  assert.equal(HTML.match(/supabase\.co[^"]*/g).join(), "supabase.co/rest/v1/rpc/");
  assert.deepEqual([...new Set(JS.match(/\brpc\("[a-z_]+"/g))].sort(), ['rpc("create_squad_room"', 'rpc("get_pubg_mbti_age_stats"', 'rpc("get_squad_room"', 'rpc("join_squad_room"', 'rpc("submit_pubg_mbti_reaction"']);
  assert.ok(JS.includes('"mri_pubg_mbti_sid_v1"') && JS.includes("}, 5000)"));
  const sum = HTML.match(/<section id="s-sum"[\s\S]*?<\/section>/)[0];
  assert.ok(sum.includes("당신의 나이대는?") && sum.includes("나이대를 고르면 실시간 누적 순위가 바로 나와요"));
});

test("age average board: hidden under 10 people, exact server numbers from 10, -- for an empty band", () => {
  const g = (age_group, count, avg_ms) => ({ age_group, count, avg_ms }), four = [g("10s", 3, 182), g("20s", 4, 195), g("30s", 3, 212), g("40p", 2, 238)];
  for (const bad of [null, undefined, {}, { overall_total: 9, groups: four }, { overall_total: 12 }, { overall_total: 12, groups: [] }, { overall_total: 12, groups: [g("10s", 0, null)] }]) assert.equal(P.ageStats(bad), null, JSON.stringify(bad));
  const cells = (s) => P.ageStats(s).cells.map((c) => c.label + " " + c.ms).join(" | ");
  assert.equal(cells({ overall_total: 12, groups: four }), "10대 182ms | 20대 195ms | 30대 212ms | 40대+ 238ms");
  assert.equal(cells({ overall_total: 10, groups: [g("30s", 10, 1212), g("40p", 0, null)] }), "10대 -- | 20대 -- | 30대 1,212ms | 40대+ --");
  assert.equal(P.ageStats({ overall_total: 12480, groups: four }).total, "총 12,480명 참여");
  for (const id of ["sum-avgs", "r-avgs"]) assert.ok(HTML.includes(`<div class="avgs" id="${id}" hidden></div>`), id);
  assert.ok(JS.includes("연령대별 실시간 평균") && JS.includes('"잠시 후 다시 눌러 주세요"'));
});

test("share image is a light 1200x630 PNG and both tags point at the same version", () => {
  const b = fs.readFileSync(path.join(ROOT, "assets/pubg-mbti-og.png"));
  assert.equal(b.toString("latin1", 1, 4), "PNG"); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1200, 630]); assert.ok(b.length <= 250 * 1024, String(b.length));
  const url = "https://kill.mriacademy.gg/assets/pubg-mbti-og.png?v=52";
  for (const t of ['property="og:image"', 'name="twitter:image"']) assert.ok(HTML.includes(`<meta ${t} content="${url}">`), t);
  assert.ok(HTML.includes('og:image:width" content="1200"') && HTML.includes('og:image:height" content="630"'));
});

test("pro roster: 13 Korean and 3 global, each with a highlight search link", () => {
  const ids = CODES.map((c) => P.proOf(c).id); for (const n of ["EEND", "Heather", "DIEL", "Rain1ng"]) assert.ok(ids.includes(n), n);
  assert.equal(CODES.filter((c) => /^[가-힣]{2,4}$/.test(P.proOf(c).real.split(", ")[1])).length, 13);
  for (const c of CODES) { const p = D.types[c].pro; assert.equal(p.highlightUrl, "https://www.youtube.com/results?search_query=" + encodeURIComponent(p.youtubeQuery)); assert.ok(p.highlightButton.includes(P.proOf(c).id)); }
});

test("reflex age covers every speed without a gap", () => {
  for (const [ms, age] of [[130, 17], [155, 17], [156, 19], [180, 19], [181, 22], [205, 22], [206, 27], [235, 27], [236, 34], [265, 34], [266, 44], [310, 44], [311, 55], [1500, 55], [99999, 55]]) assert.equal(P.reflex(ms).age, age, String(ms));
  assert.equal(P.ageLine(170), "반사신경 나이 19세");
});

test("challenge link: round trip, clamps, and nothing free-form gets on screen", () => {
  const q = (u) => JSON.parse(JSON.stringify(P.readVs(new URL(u).search)));
  for (const t of P.TAUNTS) assert.deepEqual(q(P.vsUrl("이 무리&?#=", 187, "CABK-B", t.id)), { name: "이 무리?#=", ms: 187, type: "CABK-B", taunt: JSON.parse(JSON.stringify(t)) });
  assert.equal(q(P.vsUrl("", 187, "", "smoke")).name, "도전자");
  const evil = q("https://x/?vs_name=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E%E2%80%AE%00&vs_ms=200&vs_type=%3Cb%3E&vs_taunt=%3Cscript%3Ehttp%3A%2F%2Fbad");
  assert.ok(!/[<>\u202e\u0000]/.test(evil.name) && [...evil.name].length <= 12); assert.equal(evil.type, ""); assert.equal(evil.taunt.id, "smoke");
  for (const v of ["", "129", "1501", "-5", "1e3", "200.5", "abc", "99999"]) assert.equal(P.readVs("?vs_name=a&vs_ms=" + v), null, v);
  assert.equal(P.readRoom("?room=m8k4"), "M8K4"); for (const v of ["M8K", "M8K0", "OIL1", "M8K45", "<b>x"]) assert.equal(P.readRoom("?room=" + encodeURIComponent(v)), "", v);
});

test("versus card and rank tags", () => {
  const v = (a, b) => { const r = P.versus(a, b); return [r.kind, r.head]; };
  assert.deepEqual(v(170, 187), ["win", "👑 17ms 차이로 참교육 완료!"]); assert.deepEqual(v(200, 187), ["lose", "💀 13ms 차이로 패배!"]); assert.deepEqual(v(187, 187), ["draw", "⚡ 소름! 1ms도 안 틀리고 동점!"]);
  for (let d = -4; d < 5; d++) assert.ok(P.versus(200 + d, 200).say.length > 8);
  assert.deepEqual([0, 1, 2].map((i) => P.rankName(i, 3) + " " + P.rankTag(i, 3)), ["1위 👑 오늘 1선 확정", "2위 🔥 2선 백업 대기", "꼴찌 💀 오늘 운전 담당"]);
  assert.equal(P.rankName(0, 1) + " " + P.rankTag(0, 1), "1위 👑 오늘 1선 확정");
  for (const t of P.TAUNTS) assert.doesNotMatch(P.vsText(187, t), /[{}]/);
});

test("other people's words are only ever written as text", () => {
  const viral = JS.slice(JS.indexOf("/* 1:1 도발장과 서열방"), JS.indexOf("/* 스토리 포스터"));
  assert.ok(viral.length > 3000); assert.doesNotMatch(viral, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
});

test("app privacy page names the app, the contact, every item sent, and uses no banned copy", () => {
  const p = fs.readFileSync(path.join(ROOT, "mri-scan-privacy.html"), "utf8");
  for (const w of ["MRI SCAN: FPS 반응속도 & 배틀로얄 MBTI", "gg.mriacademy.mriscan", "mailto:shlee9498@gmail.com", "익명 ID", "닉네임", "나이대", "기기 종류", "Supabase", "2026-12-28"]) assert.ok(p.includes(w), w);
  assert.doesNotMatch(p, /[\u00b7\u2022\u30fb\u318d\u2219]|&middot;|회비|무료|조건 ?없|서바이버|<script|PUBG|배틀그라운드/);
});

// 정본 JSON과 대조: MBTI_CANON=<정본데이터.json> 을 주면 실행
test("matches the canonical data file", { skip: !process.env.MBTI_CANON }, () => {
  const c = JSON.parse(fs.readFileSync(process.env.MBTI_CANON, "utf8"));
  delete c.subtypes.rule; delete c.version;
  assert.deepEqual(D, c);
});
