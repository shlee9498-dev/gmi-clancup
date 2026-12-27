"use strict";
// 배그 반응속도 & 배그 MBTI: 문구 규칙, 등급 경계, 16유형 도달, 전환 링크
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const HTML = fs.readFileSync(path.resolve(__dirname, "..", "pubg-mbti.html"), "utf8").replace(/\r\n/g, "\n");
const JS = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
const P = vm.createContext({});
vm.runInContext(JS.slice(JS.indexOf("/* DATA"), JS.indexOf("/* UI */")), P);
const CODES = ["C", "F"].flatMap((a) => ["A", "S"].flatMap((b) => ["B", "I"].flatMap((c) => ["R", "K"].map((d) => a + b + c + d))));

test("page script parses", () => { new vm.Script(JS); });

test("banned copy never appears", () => {
  assert.doesNotMatch(HTML, /[\u00b7\u2022\u30fb\u318d\u2027\u2219\u22c5\uff65]|&middot;|&bull;|&#183;/);
  for (const w of ["회비 0원", "무료", "조건 없", "조건없"]) assert.ok(!HTML.includes(w), w);
  assert.doesNotMatch(HTML, /\p{Emoji_Presentation}/u);
});

test("conversion links and clan copy", () => {
  assert.ok(HTML.includes('href="https://mriacademy.gg/?utm_source=mbti_test&amp;utm_medium=viral"'));
  assert.ok(HTML.includes('href="https://discord.gg/YfZD8d22wJ"'));
  assert.ok(HTML.includes("가입비 없음! 필요한 건 인성과 게임 열정뿐! 만 18세 이상, 배그 500시간 이상, 다음 시즌 6주차 수요일 예정"));
});

test("tier edges", () => {
  const want = [[90, 0], [150, 0], [151, 1], [185, 1], [186, 2], [225, 2], [226, 3], [270, 3], [271, 4], [5000, 4]];
  for (const [ms, i] of want) assert.equal(P.tierOf(ms), P.TIERS[i], String(ms));
  assert.equal(P.average([180, 190, 201]), 190);
});

test("8 questions, 2 per axis, every one of 16 types is reachable at any speed", () => {
  assert.equal(P.QS.length, 8);
  P.QS.forEach((q, i) => { const x = P.AXES[i >> 1]; assert.equal(q.o.map((o) => o[0]).join(""), x.a + x.b); });
  for (const ms of [140, 225, 226, 400]) {
    const seen = {};
    for (let n = 0; n < 256; n++) {
      const ax = P.score(P.QS.map((q, i) => q.o[(n >> i) & 1][0]), ms);
      for (const a of ax) assert.ok([0, 20, 40, 60, 80, 100].includes(a.pct));
      const c = P.codeOf(ax); seen[c] = (seen[c] || 0) + 1;
    }
    assert.deepEqual(Object.keys(seen).sort(), [...CODES].sort());
  }
});

test("agreeing answers always win their axis, reaction speed only settles a split", () => {
  for (const ms of [140, 400]) assert.equal(P.codeOf(P.score([..."CCSSBBKK"], ms)), "CSBK");
  assert.equal(P.codeOf(P.score([..."CFASBIRK"], 200)), "CAIR");
  assert.equal(P.codeOf(P.score([..."CFASBIRK"], 260)), "FSIR");
});

test("all 16 types are complete", () => {
  assert.deepEqual(Object.keys(P.TYPES).sort(), [...CODES].sort());
  for (const [c, t] of Object.entries(P.TYPES)) {
    for (const k of ["name", "sum", "rx", "weak", "pos", "gun"]) assert.ok(t[k], c + " " + k);
    assert.equal(t.good.length, 2); assert.ok(P.TYPES[t.duo], c);
    for (const ms of [150, 200, 300]) assert.ok(P.tipOf(c, ms));
    assert.ok(P.shareText(c, 187).includes("187ms") && P.shareText(c, 187).includes(t.name) && P.shareText(c, 187).endsWith("https://kill.mriacademy.gg/pubg-mbti.html"));
  }
  assert.equal(new Set(Object.values(P.TYPES).map((t) => t.name)).size, 16);
});

test("measurement path: pointerdown, rAF, performance.now, no click on the pad", () => {
  assert.match(JS, /requestAnimationFrame\(function \(\) \{ setPad\("go"[^}]*t0 = performance\.now\(\)/);
  assert.ok(JS.includes('pad.addEventListener("pointerdown", press)'));
  assert.doesNotMatch(JS, /pad\.onclick|pad\.addEventListener\("click"/);
  assert.ok(JS.includes("1500 + Math.random() * 2500"));
});
