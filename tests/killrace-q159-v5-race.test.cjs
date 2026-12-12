"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const V5 = require(path.join(ROOT, "killrace", "race-v5.js"));
const BOARD_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-board.html"), "utf8");
const APP_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-app.html"), "utf8");
const TIERS_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-tiers.html"), "utf8");
const HUB_HTML = fs.readFileSync(path.join(ROOT, "killrace", "index.html"), "utf8");
const HUB_JS = fs.readFileSync(path.join(ROOT, "killrace", "app.js"), "utf8");
const APPLY_HTML = fs.readFileSync(path.join(ROOT, "killnaegi.html"), "utf8");

function extractInlineScripts(html) {
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1].trim()) scripts.push(m[1]);
  }
  return scripts;
}

function flushMicrotasks() {
  return new Promise((resolve) =>
    setImmediate(() => setImmediate(() => setImmediate(() => setImmediate(resolve))))
  );
}

function makeClassList() {
  const set = new Set();
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    toggle(c, force) {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return !!force;
    },
    contains: (c) => set.has(c),
  };
}

function makeElement(id) {
  const listeners = {};
  const attrs = {};
  return {
    id,
    value: "",
    checked: false,
    innerHTML: "",
    textContent: "",
    hidden: false,
    disabled: false,
    className: "",
    href: "",
    src: "",
    alt: "",
    style: {},
    dataset: {},
    classList: makeClassList(),
    focus() {},
    scrollIntoView() {},
    remove() {},
    contains() { return false; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    setAttribute(k, v) { attrs[k] = String(v); },
    removeAttribute(k) { delete attrs[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    _listeners: listeners,
  };
}

function createObsBoardHarness({ search = "?obs=1", onFetch, demoInject = null }) {
  const scriptCode = extractInlineScripts(BOARD_HTML)[0];
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(BOARD_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const bodyClass = makeClassList();
  const docElClass = makeClassList();
  const document = {
    title: "",
    activeElement: null,
    documentElement: { classList: docElClass },
    body: { classList: bodyClass },
    getElementById: getEl,
    addEventListener() {},
  };
  const intervals = [];
  const timeouts = [];
  const yubiseoEvents = [];
  const winObj = {
    KillraceV5: V5,
    __KILLRACE_RACE_DEMO__: demoInject,
    CustomEvent: function CustomEvent(type, init) {
      this.type = type;
      this.detail = init && init.detail;
    },
    dispatchEvent(ev) {
      if (ev && ev.type === "killrace:yubiseo") yubiseoEvents.push(ev.detail);
    },
    onKillraceYubiseo: null,
  };
  const sandbox = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    encodeURIComponent, URL, URLSearchParams,
    window: winObj,
    location: {
      hostname: "localhost",
      origin: "http://localhost:4311",
      pathname: "/killnaegi-board.html",
      search,
      href: "http://localhost:4311/killnaegi-board.html" + search,
    },
    document,
    sessionStorage: { getItem: () => null, setItem() {} },
    localStorage: { getItem: () => null, setItem() {} },
    history: { replaceState() {} },
    navigator: {},
    confirm: () => true,
    prompt: () => null,
    setTimeout: (fn, ms) => {
      const entry = { id: timeouts.length + 1, fn, ms, cleared: false, fired: false };
      timeouts.push(entry);
      return entry.id;
    },
    clearTimeout: (id) => {
      const hit = timeouts.find((t) => t.id === id);
      if (hit) hit.cleared = true;
    },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    clearInterval() {},
    fetch: (url, opts = {}) => onFetch(String(url), opts),
  };
  vm.runInNewContext(scriptCode, sandbox, { filename: "killnaegi-board.obs-v5.js" });
  return { getEl, bodyClass, winObj, intervals, timeouts, yubiseoEvents };
}

test("1. Canonical TIER_DEATH_PENALTY & TIER_ALLOT tables + Part B 4 mandatory zero-contrib boundary cases", () => {
  // Canonical tier death penalties (q_1797159 / q_1797160)
  assert.equal(V5.deathPenaltyForTier(1), -5);
  assert.equal(V5.deathPenaltyForTier(1.5), -5);
  assert.equal(V5.deathPenaltyForTier("1.5T"), -5);
  assert.equal(V5.deathPenaltyForTier(2), -4);
  assert.equal(V5.deathPenaltyForTier(3), -4);
  assert.equal(V5.deathPenaltyForTier(4), -3);
  assert.equal(V5.deathPenaltyForTier(5), -3);
  assert.equal(V5.deathPenaltyForTier(6), -2);
  assert.equal(V5.deathPenaltyForTier(7), -2);
  assert.equal(V5.deathPenaltyForTier(8), -1);
  assert.equal(V5.deathPenaltyForTier(9), -1);
  assert.equal(V5.deathPenaltyForTier(null, true), -2);
  assert.equal(V5.deathPenaltyForTier("첫참가"), -2);
  assert.equal(V5.deathPenaltyForTier("배치(잠정)"), -2);

  // Canonical TIER_ALLOT (+30% rounded, x80% goal reflection)
  const expectedAllot = [
    [1, 83, 66],
    [1.5, 72, 57],
    [2, 55, 44],
    [3, 42, 33],
    [4, 35, 28],
    [5, 29, 23],
    [6, 21, 17],
    [7, 17, 14],
    [8, 14, 11],
    [9, 10, 8],
    [null, 17, 14],
  ];
  for (const [tier, allot, goal] of expectedAllot) {
    assert.deepEqual(V5.allotForTier(tier, tier == null), { allot, goal });
  }

  // Part B Boundary (1): Blank / empty cells MUST NOT falsely penalize
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: "", damage: "" }), 0);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: null, damage: null }), 0);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: undefined, damage: 50 }), 0);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: 0, damage: "   " }), 0);

  // Part B Boundary (2): Strict < 100 damage boundary (99 -> penalty, 100 -> 0)
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: 0, damage: 99 }), -5);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1.5, kills: 0, damage: 99 }), -5);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 2, kills: 0, damage: 99 }), -4);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 7, kills: 0, damage: 0 }), -2);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 9, kills: 0, damage: 99 }), -1);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: 0, damage: 100 }), 0);

  // Part B Boundary (3): 1 kill + 50 dmg OR 0 kill + 100 dmg -> 0 penalty
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: 1, damage: 50 }), 0);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 3, kills: 0, damage: 100 }), 0);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: 0, damage: 0, dead: false }), 0);

  // Part B Boundary (4): Leave / late revive = -10 fixed priority
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 9, kills: 5, damage: 800, leave: true }), -10);
  assert.equal(V5.calcZeroContribDeathPenalty({ tier: 1, kills: 0, damage: 0, lateRevive: true }), -10);
});

test("2. GmI HEX palette, pace line, unentered pendingRounds fairness, timeout_zero, and 22:00+5m grace -> final", () => {
  const start = Date.UTC(2026, 11, 13, 11, 0, 0); // 20:00 KST
  const end = start + 120 * 60000; // 22:00 KST

  // Exact GmI Part B HEX team colors
  assert.deepEqual(
    V5.GMI_TEAM_COLORS.map((c) => c.obs),
    ["#FF3352", "#00D9FF", "#1AE66B", "#B47CFF", "#FFB830", "#F0A3CF"]
  );
  assert.equal(V5.LAST_PLACE_BAR_COLOR, "#EF4444");
  assert.equal(V5.AHEAD_COLOR, "#22C55E");
  assert.equal(V5.WAIT_COLOR, "#9CA3AF");

  // Unentered rounds fairness (q_1797161): Team2 has 1 entered round (40%) + 1 pending round -> effectivePacePct halved from 60% to 30% -> 여유!
  const mid = V5.computeRaceSnapshot({
    startMs: start,
    endMs: end,
    nowMs: start + 72 * 60000, // 60% elapsed
    phase: "in_match",
    teams: [
      { name: "1팀", teamIndex: 1, goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 35 }, { seq: 2, status: "confirmed", score: 35 }] }, // 70% >= 60% -> 여유
      { name: "2팀", teamIndex: 2, goal: 100, pendingRounds: 1, rounds: [{ seq: 1, status: "confirmed", score: 40 }] }, // 40% >= 30% -> 여유 (NOT penalized for late input!)
      { name: "3팀", teamIndex: 3, goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 25 }, { seq: 2, status: "timeout_zero", note: "시간 초과 · 0점" }] }, // timeout_zero = 0 pts, NOT pending!
    ],
  });

  assert.equal(mid.pacePct, 60);
  assert.equal(mid.byName["1팀"].paceStatus, "ahead");
  assert.equal(mid.byName["1팀"].paceLabel, "여유");
  assert.equal(mid.byName["1팀"].isFirst, true);
  assert.equal(mid.byName["1팀"].color, "#FF3352");

  assert.equal(mid.byName["2팀"].pendingRounds, 1);
  assert.equal(mid.byName["2팀"].effectivePacePct, 30);
  assert.equal(mid.byName["2팀"].paceStatus, "ahead");
  assert.equal(mid.byName["2팀"].paceLabel, "여유");

  // timeout_zero scores 0 and is NEVER miscounted as pendingRounds
  assert.equal(mid.byName["3팀"].score, 25);
  assert.equal(mid.byName["3팀"].timeoutZeroCount, 1);
  assert.equal(mid.byName["3팀"].pendingRounds, 0);
  assert.equal(mid.byName["3팀"].paceStatus, "behind");
  assert.match(mid.byName["3팀"].paceLabel, /^위기 · 판당 \+\d+점 필요$/);
  assert.equal(mid.byName["3팀"].isLast, true);
  assert.equal(mid.byName["3팀"].barColor, "#EF4444");

  // Yubiseo strictly blocked during in_match!
  assert.equal(mid.yubiseoEvent, null);
  assert.equal(mid.activeYubiseo, null);

  // 22:00~22:05 grace period (5m)
  const grace = V5.computeRaceSnapshot({
    startMs: start,
    endMs: end,
    nowMs: end + 2 * 60000, // 22:02
    phase: "grace",
    teams: [
      { name: "1팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 100 }] },
      { name: "2팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 60 }] },
    ],
  }, mid);
  assert.equal(grace.timeState.status, "grace");
  assert.equal(grace.timeState.graceRemainSec, 180);
  assert.ok(grace.yubiseoEvent && grace.yubiseoEvent.type === "grace");
  assert.match(grace.yubiseoEvent.text, /22시 끝! 5분 뒤 마지막 판까지 확정되면 벌칙 팀 발표할게~/);

  // Post 22:05 -> final confirmed
  const fin = V5.computeRaceSnapshot({
    startMs: start,
    endMs: end,
    nowMs: end + 6 * 60000, // 22:06
    phase: "final",
    teams: [
      { name: "1팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 100 }] },
      { name: "2팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 60 }] },
    ],
  }, grace);
  assert.equal(fin.timeState.status, "final");
  assert.ok(fin.yubiseoEvent && fin.yubiseoEvent.type === "final");
  assert.match(fin.yubiseoEvent.text, /최종 확정! 우승 1팀, 벌칙 2팀 당첨~/);
});

test("3. q_1797162 🟡 provisional -> 🟢 confirmed flash trigger, bot exclusion delta, 3s rank takeover banner, 🔥/💤 highlights, & 30s Yubiseo cooldown", () => {
  const start = Date.UTC(2026, 11, 13, 11, 0, 0);
  const end = start + 120 * 60000;

  // Tick 1: Round 2 manual provisional (🟡) -> 1팀 leads 59/120 (49.2%), 2팀 55/112 (49.1%)
  const t1 = V5.computeRaceSnapshot({
    startMs: start,
    endMs: end,
    nowMs: start + 42 * 60000,
    phase: "in_match",
    teams: [
      {
        name: "1팀", teamIndex: 1, goal: 120,
        rounds: [
          { seq: 1, status: "confirmed", score: 38, players: [{ discordNick: "이무리", tier: 1, kills: 6, damage: 720 }] },
          { seq: 2, status: "provisional", score: 21, players: [{ discordNick: "이무리", tier: 1, kills: 5, damage: 460 }] },
        ],
      },
      {
        name: "2팀", teamIndex: 2, goal: 112,
        rounds: [
          { seq: 1, status: "confirmed", score: 25, players: [{ discordNick: "서연", tier: 6, kills: 0, damage: 60 }] },
          { seq: 2, status: "provisional", score: 30, chicken: true, players: [
            { discordNick: "하늘", tier: 2, kills: 7, damage: 810 },
            { discordNick: "서연", tier: 6, kills: 0, damage: 40 },
          ] },
        ],
      },
    ],
  });
  assert.equal(t1.teams[0].name, "1팀");
  assert.equal(t1.byName["1팀"].provisionalCount, 1);
  assert.equal(t1.byName["1팀"].confirmFlash, false);
  assert.equal(t1.yubiseoEvent, null, "in_match must never fire Yubiseo");
  // 🔥 hot player & 💤 2 consecutive zero-contrib rounds
  assert.equal(t1.hotPlayer.nick, "하늘");
  assert.equal(t1.hotPlayer.kills, 7);
  assert.equal(t1.hotPlayer.damage, 810);
  assert.equal(t1.coldPlayers.length, 1);
  assert.equal(t1.coldPlayers[0].nick, "서연");

  // Tick 2 (2 min later, post_round): Bot confirms round 2 -> 1팀 drops -3 (bot kills excluded) => 56/120 (46.7%), 2팀 overtakes to #1!
  const t2Now = start + 44 * 60000;
  const t2 = V5.computeRaceSnapshot({
    startMs: start,
    endMs: end,
    nowMs: t2Now,
    phase: "post_round",
    teams: [
      {
        name: "1팀", teamIndex: 1, goal: 120,
        rounds: [
          { seq: 1, status: "confirmed", score: 38 },
          { seq: 2, status: "confirmed", score: 18, provisionalScore: 21, botExcludedDelta: -3 },
        ],
      },
      {
        name: "2팀", teamIndex: 2, goal: 112,
        rounds: [
          { seq: 1, status: "confirmed", score: 25 },
          { seq: 2, status: "confirmed", score: 30, provisionalScore: 30, botExcludedDelta: 0, chicken: true },
        ],
      },
    ],
  }, t1);

  assert.equal(t2.teams[0].name, "2팀");
  assert.equal(t2.byName["1팀"].score, 56);
  assert.equal(t2.byName["1팀"].confirmFlash, true);
  assert.equal(t2.byName["1팀"].confirmFlashDelta, -3);
  assert.equal(t2.byName["1팀"].confirmFlashNote, "🟢 확정 · 봇 제외 -3점");
  assert.equal(t2.byName["2팀"].confirmFlash, true);
  assert.equal(t2.byName["2팀"].confirmFlashNote, "🟢 확정");

  // Rank takeover 3-second banner
  assert.ok(t2.rankBanner);
  assert.equal(t2.rankBanner.text, "2팀 1위 탈환");
  assert.equal(t2.rankBanner.expiresAt - t2.rankBanner.startedAt, 3000);

  // Yubiseo fires bot_confirm_rank on post_round!
  assert.ok(t2.yubiseoEvent);
  assert.equal(t2.yubiseoEvent.type, "bot_confirm_rank");
  assert.match(t2.yubiseoEvent.text, /잠깐, 봇 확정 뜨니까 순위 바뀌었어!/);

  // Tick 3 (3.5s later, same order -> 3s rank banner & 0.7s flash pulse both expire cleanly)
  const t3 = V5.computeRaceSnapshot({
    startMs: start,
    endMs: end,
    nowMs: t2Now + 3500,
    phase: "post_round",
    teams: [
      { name: "1팀", teamIndex: 1, goal: 120, rounds: [{ seq: 1, status: "confirmed", score: 56 }] },
      { name: "2팀", teamIndex: 2, goal: 112, rounds: [{ seq: 1, status: "confirmed", score: 55 }] },
    ],
  }, t2);
  assert.equal(t3.rankBanner, null, "rank takeover banner must expire after 3000ms");
  assert.equal(t3.byName["1팀"].confirmFlash, false, "0.7s flash pulse must expire cleanly");

  // Tick 4 (10s after t2 -> even on rank change, Yubiseo MUST respect 30s+ cooldown)
  const t4 = V5.computeRaceSnapshot({
    startMs: start,
    endMs: end,
    nowMs: t2Now + 10000,
    phase: "post_round",
    teams: [
      { name: "1팀", teamIndex: 1, goal: 120, rounds: [{ seq: 1, status: "confirmed", score: 70 }] },
      { name: "2팀", teamIndex: 2, goal: 112, rounds: [{ seq: 1, status: "confirmed", score: 55 }] },
    ],
  }, t3);
  assert.equal(t4.yubiseoEvent, null, "Yubiseo must respect 30s+ cooldown");
});

test("4. killnaegi-board.html ?obs=1 v5 HUD: 20s polling, gviz fallback, ?pos= option, ?demo=round9, and forbidden-copy check", async () => {
  // Forbidden words from Part B must NOT appear in race-v5.js INPUT_RULE_COPY
  for (const bad of ["30초", "제한시간 내 미입력 감점", "사망 체크", "150%캡", "차등 분배", "버닝"]) {
    assert.equal(V5.INPUT_RULE_COPY.includes(bad), false, `INPUT_RULE_COPY must not include ${bad}`);
  }
  assert.match(V5.INPUT_RULE_COPY, /다음 판 비행기에서 뛰어내리기 전까지/);

  // gviz parser test
  const sampleGviz = '/*O_o*/\ngoogle.visualization.Query.setResponse({"table":{"cols":[{"label":"팀"},{"label":"목표"},{"label":"총점"},{"label":"대기"},{"label":"상태"}],"rows":[{"c":[{"v":"1팀"},{"v":120},{"v":64},{"v":0},{"v":"🟢 확정"}]},{"c":[{"v":"2팀"},{"v":112},{"v":40},{"v":1},{"v":"🟡 잠정"}]}]}});';
  const parsedGviz = V5.parseGvizResponse(sampleGviz);
  assert.ok(parsedGviz && parsedGviz.teams.length === 2);
  assert.equal(parsedGviz.teams[0].score, 64);
  assert.equal(parsedGviz.teams[1].pendingRounds, 1);

  // ?obs=1&demo=round9&pos=tl -> renders top-left HUD immediately & steps through 🟡->🟢 flash + 3s banner + Yubiseo
  const hDemo = createObsBoardHarness({
    search: "?obs=1&demo=round9&pos=tl",
    onFetch: async () => ({ ok: true, status: 200, json: async () => ({ teams: [], event: { name: "9회", start: Date.now(), end: Date.now() + 3600000 } }) }),
  });
  await flushMicrotasks();

  assert.equal(hDemo.getEl("v5RaceHud").hidden, false);
  assert.equal(hDemo.bodyClass.contains("obs-v5-active"), true);
  assert.match(hDemo.getEl("v5RaceHud").className, /pos-tl/);
  assert.match(hDemo.getEl("v5RaceHud").innerHTML, /⏳ 1판 대기/);
  assert.equal(hDemo.yubiseoEvents.length, 0, "Step 1 (in_match) must NOT emit Yubiseo event");

  // Step 2 (manual 🟡 provisional) & Step 3 (bot 🟢 confirmed + -3 flash + 2팀 1위 탈환 + Yubiseo)
  const demoInterval = hDemo.intervals.find((x) => x.ms === 6000);
  assert.ok(demoInterval, "demo timeline should schedule stepping interval");
  demoInterval.fn(); // Step 2 (🟡 provisional)
  assert.match(hDemo.getEl("v5RaceHud").innerHTML, /🟡 잠정/);
  demoInterval.fn(); // Step 3 (🟢 confirmed + flash + 2팀 1위 탈환)
  const step3Html = hDemo.getEl("v5RaceHud").innerHTML;
  assert.match(step3Html, /v5-num-pulse/);
  assert.match(step3Html, /🟢 확정 · 봇 제외 -3점/);
  assert.match(step3Html, /2팀 1위 탈환/);
  assert.match(step3Html, /🔥 핫한 사람 하늘 · 7킬 · 810딜/);
  assert.match(step3Html, /💤 2판 연속 기여 0 · 서연/);
  assert.ok(hDemo.yubiseoEvents.some((e) => e.type === "bot_confirm_rank"));

  // Step 4 (timeout_zero), Step 5 (grace), Step 6 (final)
  demoInterval.fn();
  assert.match(hDemo.getEl("v5RaceHud").innerHTML, /시간 초과 · 0점/);
  demoInterval.fn();
  assert.match(hDemo.getEl("v5RaceHud").innerHTML, /입력 유예/);
  demoInterval.fn();
  assert.match(hDemo.getEl("v5RaceHud").innerHTML, /최종 결과 확정/);

  // Live ?obs=1 polling checks 20s interval & /api/killrace/v5-sheet + gviz fallback
  const fetchedUrls = [];
  const hPoll = createObsBoardHarness({
    search: "?obs=1&sheet=1AbCdEfGhIjKlMnOpQrStUvWxYz123456",
    onFetch: async (url) => {
      fetchedUrls.push(url);
      if (url.includes("/api/killrace/v5-sheet")) return { ok: false, status: 404, json: async () => ({}) };
      if (url.includes("gviz/tq")) return { ok: true, status: 200, text: async () => sampleGviz };
      return { ok: true, status: 200, json: async () => ({ teams: [], event: { name: "9회", start: Date.now(), end: Date.now() + 3600000 } }) };
    },
  });
  await flushMicrotasks();
  assert.ok(fetchedUrls.some((u) => u.includes("/api/killrace/v5-sheet")));
  assert.ok(fetchedUrls.some((u) => u.includes("docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/gviz/tq")));
  assert.ok(hPoll.intervals.some((x) => x.ms === 20000), "live v5-sheet polling interval must be 20,000ms (20s)");
  assert.match(hPoll.getEl("v5RaceHud").innerHTML, /1팀/);
  assert.match(hPoll.getEl("v5RaceHud").innerHTML, /⏳ 1판 대기/);
});

test("5. 배치(잠정) is NEVER overwritten as 첫참가 across killnaegi-app.html, killrace/index.html, killnaegi-tiers.html, and killnaegi.html (and switches cleanly on live records)", async () => {
  // Pure helper checks
  assert.equal(V5.isPlacementProvisional({ tier: 4, tierSource: "placement", isFirstParticipation: true }), true);
  assert.equal(V5.isPlacementProvisional({ tier: null, tierLabel: "배치(잠정)" }), true);
  assert.equal(V5.isPlacementProvisional({ tier: 4, tierSource: "killrace", games: 2 }), false, "live killrace record must replace 배치(잠정)");
  assert.equal(V5.isPlacementProvisional({ tier: null, isFirstParticipation: true, tierLabel: "첫참가" }), false);

  // Check killnaegi-app.html: 배치(잠정) with numeric tier (4T) & unplaced 배치(잠정) (null tier) + switched live tier
  const appScripts = extractInlineScripts(APP_HTML);
  const appMain = appScripts[appScripts.length - 1];
  const appEls = new Map();
  let m;
  const idRe = /\bid="([^"]+)"/g;
  while ((m = idRe.exec(APP_HTML)) !== null) appEls.set(m[1], makeElement(m[1]));
  const getAppEl = (id) => { if (!appEls.has(id)) appEls.set(id, makeElement(id)); return appEls.get(id); };
  const appWin = {
    location: { hostname: "localhost", origin: "http://localhost:4311", pathname: "/killnaegi-app.html", search: "", hash: "#home", href: "http://localhost:4311/killnaegi-app.html#home" },
    document: { readyState: "complete", documentElement: { classList: makeClassList() }, body: { classList: makeClassList() }, getElementById: getAppEl, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    knReady: false, knOops() {}, addEventListener() {}, scrollTo() {}, open() {}, matchMedia: () => ({ matches: true }), requestIdleCallback() {},
  };
  vm.runInNewContext(appMain, {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    Uint8Array, encodeURIComponent, URL, URLSearchParams, window: appWin, location: appWin.location, document: appWin.document,
    localStorage: { getItem: (k) => (k === "kr_token" ? "tok" : null), setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    history: { replaceState() {} }, navigator: {}, confirm: () => true, prompt: () => null,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, AbortController: undefined, Image: function () {},
    fetch: async (url) => {
      if (url.includes("/api/killrace/me/standing")) {
        return { ok: true, status: 200, json: async () => ({ linked: true, ign: "PlacedPro", tier: { tier: 4, tierSource: "placement", tierLabel: "배치(잠정)", isFirstParticipation: true }, leaderboard: null }) };
      }
      if (url.includes("/api/killrace/me")) return { ok: true, status: 200, json: async () => ({ member: { ign: "PlacedPro", linked: true } }) };
      if (url.includes("/api/killrace/tiers")) {
        return {
          ok: true, status: 200,
          json: async () => ({
            list: [
              { ign: "PlacedPro", tier: 4, tierSource: "placement", tierLabel: "배치(잠정)", isFirstParticipation: true, games: 0 },
              { ign: "PlacedUnranked", tier: null, tierSource: "placement", tierLabel: "배치(잠정)", games: 0 },
              { ign: "LiveReplaced", tier: 3, tierSource: "killrace", games: 3, provisional: true },
              { ign: "TrueFirst", tier: null, isFirstParticipation: true, tierLabel: "첫참가", games: 0 },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  }, { filename: "killnaegi-app.placement.js" });
  await flushMicrotasks();

  const myTierHtml = getAppEl("homeMyTierBody").innerHTML;
  assert.match(myTierHtml, /PlacedPro · 4T 다이아몬드/);
  assert.match(myTierHtml, /배치\(잠정\)/);
  assert.match(myTierHtml, /개인 할당 35점 \(목표 28점\) · 기여0 사망 −3/);
  assert.equal(myTierHtml.includes("첫참가"), false, "배치(잠정) user must NEVER be overwritten with 첫참가");

  const standingHtml = getAppEl("rankChip").innerHTML;
  assert.match(standingHtml, /나는 <b>4티어<\/b> \(배치\(잠정\)\)/);
  assert.equal(standingHtml.includes("첫참가"), false);

  const clanHtml = getAppEl("homeTierBody").innerHTML;
  assert.match(clanHtml, /PlacedPro[\s\S]*?배치\(잠정\)/);
  assert.match(clanHtml, /배치\(잠정\)<\/span><\/td><td><b>PlacedUnranked<\/b>/);
  assert.match(clanHtml, /3T<\/span><\/td><td><b>LiveReplaced<\/b><span class="prov-tag">잠정<\/span>/);
  assert.match(clanHtml, /첫참가<\/span><\/td><td><b>TrueFirst<\/b>/);

  // Check killrace/index.html & killnaegi-tiers.html & killnaegi.html canonical rules copy
  assert.match(APPLY_HTML, /기여 0 사망\(0킬 &amp; 개인 딜 100 미만\)/);
  assert.match(APPLY_HTML, /1T 83\(66\)/);
  assert.match(APPLY_HTML, /1\.5T 72\(57\)/);
  assert.match(APPLY_HTML, /배치 전\/첫참가 17\(14\)/);
  assert.match(APPLY_HTML, /배치\(잠정\)/);
  assert.match(TIERS_HTML, /1T 83\(66\)·−5/);
  assert.match(TIERS_HTML, /1\.5T 72\(57\)·−5/);
  assert.match(HUB_HTML, /상금 0 · 벌칙만/);
  assert.equal(HUB_JS.length > 0, true);
});

test("6. PR #147 Review BLOCK fixes: XSS sanitization, client setTimeout auto-clear (0.7s/3s/5.5s), in-match phase aliases, and 1080p right-safe default layout", async () => {
  // [보강 1] All 5 in-match phase aliases strictly block Yubiseo (matching gmi-casino-bot)
  const start = Date.UTC(2026, 11, 13, 11, 0, 0);
  const end = start + 120 * 60000;
  const prevPost = V5.computeRaceSnapshot({
    startMs: start, endMs: end, nowMs: start + 40 * 60000, phase: "post_round",
    teams: [
      { name: "1팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 100 }] },
      { name: "2팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 20 }] },
    ],
  });
  assert.ok(prevPost.activeYubiseo, "post_round goal_reached should create activeYubiseo");

  for (const alias of ["in_match", "playing", "combat", "live", "in_progress"]) {
    assert.equal(V5.isInMatchPhase(alias), true, `${alias} must be recognized as in-match phase`);
    const during = V5.computeRaceSnapshot({
      startMs: start, endMs: end, nowMs: start + 40 * 60000 + 1000, phase: alias,
      teams: [
        { name: "2팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 100 }] },
        { name: "1팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 10 }] },
      ],
    }, prevPost, { cooldownMs: 0 });
    assert.equal(during.yubiseoEvent, null, `phase=${alias} must NEVER fire Yubiseo`);
    assert.equal(during.activeYubiseo, null, `phase=${alias} must NEVER retain activeYubiseo`);
  }

  // [BLOCK 1] XSS payload in raw.hotPlayer.kills / damage / nick / color -> strictly normalized & escaped
  const xssSnap = V5.computeRaceSnapshot({
    startMs: start, endMs: end, nowMs: start + 30 * 60000, phase: "in_match",
    hotPlayer: {
      nick: '<script>alert("xss")</script>',
      kills: '<img src=x onerror=alert(1)>',
      damage: '<svg onload=alert(2)>',
    },
    teams: [
      { name: "1팀", color: 'red;background:url(javascript:alert(1))', goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 40 }] },
      { name: "2팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 30 }] },
    ],
  });
  assert.equal(xssSnap.hotPlayer.kills, 0, "malicious hotPlayer.kills string must normalize to 0");
  assert.equal(xssSnap.hotPlayer.damage, 0, "malicious hotPlayer.damage string must normalize to 0");
  assert.equal(xssSnap.byName["1팀"].color, "#FF3352", "malicious team color must fall back to safe GmI hex");

  const hXss = createObsBoardHarness({
    search: "?obs=1",
    demoInject: {
      startMs: start, endMs: end, nowMs: start + 30 * 60000, phase: "in_match",
      hotPlayer: {
        nick: '<script>alert("xss")</script>',
        kills: '<img src=x onerror=alert(1)>',
        damage: '<svg onload=alert(2)>',
      },
      teams: [
        { name: "1팀", color: 'red;background:url(javascript:alert(1))', goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 40 }] },
        { name: "2팀", goal: 100, rounds: [{ seq: 1, status: "confirmed", score: 30 }] },
      ],
    },
    onFetch: async () => ({ ok: true, status: 200, json: async () => ({ teams: [], event: { name: "9회", start, end } }) }),
  });
  await flushMicrotasks();

  // [보강 2 + 1080p 클리핑 방지] Default ?obs=1 position is pos-right-safe (top:368px, right:16px, overflow:visible) with floating .v5-float-stack outside .v5-panel
  assert.match(hXss.getEl("v5RaceHud").className, /\bpos-right-safe\b/);
  assert.match(BOARD_HTML, /\.v5-hud\.pos-right-safe\{top:368px;right:16px;left:auto;bottom:auto;overflow:visible;\}/);
  assert.match(BOARD_HTML, /\.v5-hud\.pos-right-safe \.v5-float-stack[\s\S]*?position:absolute;top:0;right:calc\(100% \+ 10px\);width:320px;/);

  const xssHtml = hXss.getEl("v5RaceHud").innerHTML;
  assert.equal(xssHtml.includes("<img"), false, "HUD innerHTML must NEVER contain raw <img tag");
  assert.equal(xssHtml.includes("<script"), false, "HUD innerHTML must NEVER contain raw <script tag");
  assert.equal(xssHtml.includes("<svg"), false, "HUD innerHTML must NEVER contain raw <svg tag");
  assert.equal(xssHtml.includes("onerror="), false, "HUD innerHTML must NEVER contain onerror=");
  assert.equal(xssHtml.includes("javascript:"), false, "HUD innerHTML must NEVER contain javascript:");
  assert.match(xssHtml, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt; · 0킬 · 0딜/);

  // ?pos=top-right maps cleanly to pos-tr
  const hTr = createObsBoardHarness({
    search: "?obs=1&pos=top-right&demo=round9",
    onFetch: async () => ({ ok: true, status: 200, json: async () => ({ teams: [], event: { name: "9회", start, end } }) }),
  });
  await flushMicrotasks();
  assert.match(hTr.getEl("v5RaceHud").className, /\bpos-tr\b/);

  // [BLOCK 2] Client setTimeout auto-clear timers for 0.7s pulse, 3s rankBanner, 5.5s Yubiseo
  const demoStep = hTr.intervals.find((x) => x.ms === 6000);
  demoStep.fn(); // Step 2 (🟡 provisional)
  const beforeStep3ActiveTimers = hTr.timeouts.filter((t) => !t.cleared && !t.fired);
  demoStep.fn(); // Step 3 (🟢 confirmed + 0.7s flash + 3s rankBanner + 5.5s Yubiseo)

  // Prior timers must have been cleared before scheduling new ones
  for (const prevT of beforeStep3ActiveTimers) {
    assert.equal(prevT.cleared, true, "stale auto-clear timers must be cleared on new snapshot");
  }

  const activeTimers = hTr.timeouts.filter((t) => !t.cleared && !t.fired);
  const flashTimer = activeTimers.find((t) => t.ms === 700);
  const bannerTimer = activeTimers.find((t) => t.ms === 3000);
  const ybTimer = activeTimers.find((t) => t.ms === 5500);
  assert.ok(flashTimer, "must schedule exact 700ms confirmFlash auto-clear timer");
  assert.ok(bannerTimer, "must schedule exact 3000ms rankBanner auto-clear timer");
  assert.ok(ybTimer, "must schedule exact 5500ms activeYubiseo auto-clear timer");

  // Initially all 3 are rendered, with rankBanner & Yubiseo inside floating .v5-float-stack outside .v5-panel
  const step3Rendered = hTr.getEl("v5RaceHud").innerHTML;
  assert.match(step3Rendered, /v5-num-pulse/);
  assert.match(step3Rendered, /v5-float-stack[\s\S]*?v5-rank-banner[\s\S]*?v5-yubiseo/);
  assert.equal(step3Rendered.indexOf("v5-float-stack") > step3Rendered.indexOf("v5-foot"), true, "v5-float-stack must render outside v5-panel after v5-foot");

  // After 700ms: pulse clears, banner & Yubiseo remain
  flashTimer.fired = true;
  flashTimer.fn();
  assert.equal(hTr.getEl("v5RaceHud").innerHTML.includes("v5-num-pulse"), false, "0.7s timer must remove v5-num-pulse");
  assert.match(hTr.getEl("v5RaceHud").innerHTML, /v5-rank-banner/);
  assert.match(hTr.getEl("v5RaceHud").innerHTML, /v5-yubiseo/);

  // After 3000ms: rank banner clears, Yubiseo remains
  bannerTimer.fired = true;
  bannerTimer.fn();
  assert.equal(hTr.getEl("v5RaceHud").innerHTML.includes("v5-rank-banner"), false, "3s timer must remove v5-rank-banner");
  assert.match(hTr.getEl("v5RaceHud").innerHTML, /v5-yubiseo/);

  // After 5500ms: Yubiseo toast clears
  ybTimer.fired = true;
  ybTimer.fn();
  assert.equal(hTr.getEl("v5RaceHud").innerHTML.includes("v5-yubiseo"), false, "5.5s timer must remove v5-yubiseo");
});
