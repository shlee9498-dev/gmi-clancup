"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const TIERS_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-tiers.html"), "utf8");
const HUB_HTML = fs.readFileSync(path.join(ROOT, "killrace", "index.html"), "utf8");
const HUB_JS = fs.readFileSync(path.join(ROOT, "killrace", "app.js"), "utf8");
const APP_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-app.html"), "utf8");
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
  return new Promise((resolve) => setImmediate(() => setImmediate(() => setImmediate(() => setImmediate(resolve)))));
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
  const subB = { textContent: "" };
  const subSmall = { textContent: "" };
  return {
    id,
    value: "",
    checked: false,
    innerHTML: "",
    textContent: "",
    placeholder: "",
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
    querySelector(sel) {
      if (sel === "b") return subB;
      if (sel === "small") return subSmall;
      return null;
    },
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
    _subB: subB,
    _subSmall: subSmall,
  };
}

function createTiersBoardHarness({ search = "", onFetch }) {
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(TIERS_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  getEl("cardModal").hidden = true;
  getEl("modalFirstEmblem").hidden = true;

  const docListeners = {};
  const canvasDrawCalls = [];
  const makeMockCanvas = () => {
    const calls = [];
    canvasDrawCalls.push(calls);
    const fakeGrad = { addColorStop() {} };
    const ctx2d = {
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      textAlign: "left",
      shadowColor: "",
      shadowBlur: 0,
      shadowOffsetY: 0,
      createLinearGradient: () => fakeGrad,
      createRadialGradient: () => fakeGrad,
      fillRect: () => {},
      beginPath() { calls.push({ op: "beginPath" }); },
      moveTo(x, y) { calls.push({ op: "moveTo", x, y }); },
      lineTo() {},
      arcTo(x1, y1, x2, y2, r) { calls.push({ op: "arcTo", x1, y1, x2, y2, r }); },
      closePath() {},
      fill() { calls.push({ op: "fill", fillStyle: ctx2d.fillStyle }); },
      stroke() {},
      save() {},
      restore() {},
      drawImage() {},
      measureText: (t) => ({ width: String(t || "").length * 14 }),
      fillText() {},
    };
    return {
      width: 0,
      height: 0,
      getContext: () => ctx2d,
      toDataURL: () => "data:image/png;base64,AAAA",
    };
  };
  const document = {
    title: "",
    body: { style: {} },
    getElementById: getEl,
    createElement: (tag) => (tag === "canvas" ? makeMockCanvas() : makeElement(tag)),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    Promise,
    URL,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    isFinite,
    isNaN,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    document,
    location: {
      hostname: "kill.mriacademy.gg",
      origin: "https://kill.mriacademy.gg",
      pathname: "/killnaegi-tiers.html",
      search,
      href: `https://kill.mriacademy.gg/killnaegi-tiers.html${search}`,
    },
    history: { replaceState() {} },
    fetch: (url, opts) => Promise.resolve(onFetch(String(url), opts || {})),
  };
  sandbox.window = sandbox;
  sandbox.window.matchMedia = () => ({ matches: false });
  sandbox.window.history = sandbox.history;
  sandbox.window.location = sandbox.location;

  const ctx = vm.createContext(sandbox);
  for (const script of extractInlineScripts(TIERS_HTML)) {
    vm.runInContext(script, ctx);
  }

  return {
    getEl,
    sandbox,
    canvasDrawCalls,
    clickPlayerIdx(idx) {
      const target = {
        closest: (sel) =>
          sel === "[data-player-idx]"
            ? { getAttribute: (k) => (k === "data-player-idx" ? String(idx) : null) }
            : null,
      };
      (docListeners.click || []).forEach((fn) => fn({ target, preventDefault() {} }));
    },
  };
}

function createHubHarness({ hash = "", local = {}, onFetch }) {
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(HUB_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  getEl("panel-home").hidden = false;
  getEl("panel-tiers").hidden = true;
  getEl("panel-account").hidden = true;

  const docListeners = {};
  const document = {
    title: "",
    getElementById: getEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };

  const localMap = new Map(Object.entries(local));
  const sessionMap = new Map();
  const makeStorage = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  });

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    Promise,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    isFinite,
    isNaN,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    document,
    localStorage: makeStorage(localMap),
    sessionStorage: makeStorage(sessionMap),
    location: {
      hostname: "kill.mriacademy.gg",
      origin: "https://kill.mriacademy.gg",
      pathname: "/killrace/index.html",
      search: "",
      hash,
      href: `https://kill.mriacademy.gg/killrace/index.html${hash}`,
      replace() {},
      reload() {},
    },
    history: { replaceState() {} },
    fetch: (url, opts) => Promise.resolve(onFetch(String(url), opts || {})),
  };
  sandbox.window = sandbox;
  sandbox.window.addEventListener = () => {};

  const ctx = vm.createContext(sandbox);
  vm.runInContext(HUB_JS, ctx);
  for (const script of extractInlineScripts(HUB_HTML)) {
    vm.runInContext(script, ctx);
  }

  return {
    getEl,
    clickSelector(attrName, attrVal, extra = {}) {
      const fake = {
        getAttribute: (k) => (k === attrName ? attrVal : extra[k] ?? null),
        closest: (sel) => (sel === `[${attrName}]` ? fake : null),
      };
      (docListeners.click || []).forEach((fn) => fn({ target: fake, preventDefault() {} }));
    },
  };
}

function createAppHarness({ hash = "#home", local = {}, onFetch }) {
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(APP_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };

  const docListeners = {};
  const document = {
    title: "",
    documentElement: { classList: makeClassList() },
    getElementById: getEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };

  const localMap = new Map(Object.entries(local));
  const sessionMap = new Map();
  const makeStorage = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  });

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    Promise,
    URLSearchParams,
    encodeURIComponent,
    decodeURIComponent,
    isFinite,
    isNaN,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    scrollTo: () => {},
    confirm: () => true,
    Image: function () {},
    document,
    localStorage: makeStorage(localMap),
    sessionStorage: makeStorage(sessionMap),
    location: {
      hostname: "kill.mriacademy.gg",
      origin: "https://kill.mriacademy.gg",
      pathname: "/killnaegi-app.html",
      search: "",
      hash,
      href: `https://kill.mriacademy.gg/killnaegi-app.html${hash}`,
      reload() {},
    },
    history: { replaceState() {} },
    fetch: (url, opts) => Promise.resolve(onFetch(String(url), opts || {})),
  };
  sandbox.window = sandbox;
  sandbox.window.addEventListener = () => {};

  const ctx = vm.createContext(sandbox);
  for (const script of extractInlineScripts(APP_HTML)) {
    vm.runInContext(script, ctx);
  }
  return { getEl };
}

test("inline <script> blocks in killnaegi-tiers.html pass node --check", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gmi-tiers-check-"));
  try {
    const scripts = extractInlineScripts(TIERS_HTML);
    assert.ok(scripts.length >= 1, "killnaegi-tiers.html must contain an inline script");
    scripts.forEach((code, idx) => {
      const f = path.join(tmpDir, `tiers_${idx}.js`);
      fs.writeFileSync(f, code, "utf8");
      execFileSync(process.execPath, ["--check", f], { stdio: "pipe" });
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("killnaegi-tiers.html computes strict personal score fallback (excluding chicken/teamDmg/death), renders rankedBlended & 첫참가 cleanly, and displays canonical formula copy", async () => {
  const now = Date.now();
  const h = createTiersBoardHarness({
    search: "?event=12",
    onFetch: async (url) => {
      if (url.includes("/api/killrace/events")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            officialSinceEventId: 10,
            currentId: 12,
            events: [{ id: 12, name: "11회 GmI 킬내기", season: "official", end: now - 60000 }],
          }),
        };
      }
      if (url.includes("/api/killrace/auto/players/12/summary")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            eventId: 12,
            eventName: "11회 GmI 킬내기",
            finished: true,
            rankings: [{ rank: 1, name: "1팀", total: 112, kills: 30 }],
            players: [
              // Player 1: canonical personalScore field
              {
                ign: "AceOne",
                team: "1팀",
                rank: 1,
                relativeTier: 1,
                tierLabel: "챌린저",
                personalScore: 8.5,
                kills: 20,
                avgDmg: 450,
                games: 5,
                percentile: 2,
              },
              // Player 2: no personalScore/ptsPerGame -> strict fallback (kills + damage/100)/games = (10 + 1500/100)/5 = 5.00
              // chickens: 3, deaths: 4, teamDamage: 9000 must be STRICTLY EXCLUDED (NOT 6.20!)
              {
                ign: "PureFormula",
                team: "1팀",
                rank: 2,
                relativeTier: 2,
                kills: 10,
                damage: 1500,
                avgDmg: 300,
                games: 5,
                chickens: 3,
                deaths: 4,
                teamDamage: 9000,
              },
              // Player 3: <10 games ranked blended
              {
                ign: "BlendedSub",
                team: "2팀",
                rank: 3,
                relativeTier: 4,
                personalScore: 4.25,
                kills: 6,
                avgDmg: 275,
                games: 4,
                rankedBlended: true,
              },
              // Player 4 & 5: 첫참가 (null tier, null rank)
              {
                ign: "NewPlayerA",
                team: "2팀",
                rank: null,
                relativeTier: null,
                tier: null,
                tierLabel: "첫참가",
                isFirstParticipation: true,
                kills: 0,
                damage: 0,
                avgDmg: 0,
                games: 0,
              },
              {
                ign: "NewPlayerB",
                team: "3팀",
                rank: null,
                relativeTier: null,
                tierLabel: "첫참가",
                isFirstParticipation: true,
                kills: 0,
                damage: 0,
                avgDmg: 0,
                games: 0,
              },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();

  // Formula explanation copy present in page HTML (1:9 canonical + switches)
  assert.match(TIERS_HTML, /팀 점수\(팀 딜 · 치킨 · 연승\) 1 : 개인\(본인 킬 · 딜\) 9/);
  assert.match(TIERS_HTML, /본인 킬 \+ 본인 딜 ÷ 100/);
  assert.match(TIERS_HTML, /봇 킬 · 봇 딜 제외/);
  assert.match(TIERS_HTML, /4 \/ 11 \/ 23 \/ 40 \/ 60 \/ 77 \/ 89 \/ 96%/);
  assert.match(TIERS_HTML, /한 번에 한 칸 승급 제한 \(기본 ON\)/);
  assert.match(TIERS_HTML, /첫참가/);

  // Strict personal score fallback for PureFormula = 5.00 (chickens=3 excluded; would be 6.20 if chicken*2 included)
  const podiumHtml = h.getEl("podiumGrid").innerHTML;
  assert.match(podiumHtml, /AceOne/);
  assert.match(podiumHtml, /PureFormula/);
  assert.match(podiumHtml, /5\.00/);
  assert.equal(podiumHtml.includes("6.20"), false, "chicken bonus must be strictly excluded from personal score");
  assert.equal(podiumHtml.includes("NewPlayerA"), false, "첫참가 player must NEVER appear on Apex Top 3 Podium");
  assert.match(podiumHtml, /개인 점수\/판/);

  // Ladder: NewPlayerA & NewPlayerB must NOT be clamped into #tier-1 (1T Challenger)
  const ladderHtml = h.getEl("tiersStack").innerHTML;
  const tier1Start = ladderHtml.indexOf('id="tier-1"');
  const tier2Start = ladderHtml.indexOf('id="tier-2"');
  const tier1Section = ladderHtml.slice(tier1Start, tier2Start);
  assert.match(tier1Section, /AceOne/);
  assert.equal(tier1Section.includes("NewPlayerA"), false, "첫참가 must NOT be clamped into 1T Challenger");
  assert.equal(tier1Section.includes("NewPlayerB"), false, "첫참가 must NOT be clamped into 1T Challenger");

  // Ranked blended badge renders cleanly
  assert.match(ladderHtml, /BlendedSub[\s\S]*?경쟁전 보정/);

  // Dedicated #tier-first section and ribbon chip render cleanly
  const firstStart = ladderHtml.indexOf('id="tier-first"');
  assert.ok(firstStart > 0, "dedicated #tier-first section must render when 첫참가 players exist");
  const firstSection = ladderHtml.slice(firstStart);
  assert.match(firstSection, /NewPlayerA/);
  assert.match(firstSection, /NewPlayerB/);
  assert.match(h.getEl("tierRibbon").className, /has-first/);
  assert.match(h.getEl("tierRibbon").innerHTML, /href="#tier-first"[\s\S]*?첫참가[\s\S]*?2명/);

  // Clicking 첫참가 player opens modal cleanly without broken emblem path
  h.clickPlayerIdx(3);
  assert.equal(h.getEl("cardModal").hidden, false);
  assert.equal(h.getEl("modalIgn").textContent, "NewPlayerA");
  assert.equal(h.getEl("modalEmblem").hidden, true);
  assert.equal(h.getEl("modalFirstEmblem").hidden, false);
  assert.match(h.getEl("modalTierBadge").textContent, /첫참가/);
  assert.equal(h.getEl("modalPts").textContent, "—");
  assert.equal(String(h.getEl("modalEmblem").src).includes("null"), false);

  // Clicking rankedBlended player shows 경쟁전 보정 & exact personal score
  h.clickPlayerIdx(2);
  assert.equal(h.getEl("modalIgn").textContent, "BlendedSub");
  assert.equal(h.getEl("modalEmblem").hidden, false);
  assert.equal(h.getEl("modalFirstEmblem").hidden, true);
  assert.match(h.getEl("modalSub").textContent, /경쟁전 보정/);
  assert.equal(h.getEl("modalPts").textContent, "4.25");

  // Regression (Nit #4): Canvas for 첫참가 (0% / isFirst) must NOT draw a 24px filled bar on top of the bar track (by=1092)
  const firstCanvasPreview = await h.sandbox.__renderTierCardPngPreview(3);
  assert.equal(firstCanvasPreview.isPng, true);
  const calls = h.canvasDrawCalls[h.canvasDrawCalls.length - 1];
  const barTrackDraws = calls.filter((c) => c.op === "moveTo" && c.y === 1092);
  assert.equal(barTrackDraws.length, 1, "첫참가 canvas must draw only the empty bar track (no misleading 24px filled bar)");
});

test("killnaegi-tiers.html does not apply .top rank highlight when a ranked player has rank: null", async () => {
  const now = Date.now();
  const h = createTiersBoardHarness({
    search: "?event=15",
    onFetch: async (url) => {
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ officialSinceEventId: 10, currentId: 15, events: [{ id: 15, name: "15회", season: "official", end: now - 60000 }] }) };
      }
      if (url.includes("/api/killrace/auto/players/15/summary")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            eventId: 15,
            eventName: "15회",
            finished: true,
            players: [
              { ign: "RankedTop", rank: 1, relativeTier: 1, personalScore: 7.5, kills: 10, avgDmg: 400, games: 4 },
              { ign: "NullRankMid", rank: null, relativeTier: 5, personalScore: 3.1, kills: 4, avgDmg: 210, games: 4 },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();
  const ladderHtml = h.getEl("tiersStack").innerHTML;
  const t5Start = ladderHtml.indexOf('id="tier-5"');
  const t6Start = ladderHtml.indexOf('id="tier-6"');
  const t5Html = ladderHtml.slice(t5Start, t6Start);
  assert.match(t5Html, /NullRankMid/);
  assert.match(t5Html, /<span class="p-rank">#2<\/span>/);
  assert.equal(t5Html.includes('class="p-rank top"'), false, "rank: null must NOT receive .p-rank.top highlight");
});

test("killrace/index.html renders 첫참가 & rankedBlended in My Tier and Clan Tier filters without dropping 첫참가 players", async () => {
  const h = createHubHarness({
    local: { kr_token: "jwt-1" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/me/standing")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            linked: true,
            ign: "FreshEntry",
            tier: { tier: null, relativeTier: null, isFirstParticipation: true, tierLabel: "첫참가", rankedBlended: true },
            leaderboard: null,
          }),
        };
      }
      if (url.includes("/api/killrace/me")) {
        return { ok: true, status: 200, json: async () => ({ member: { ign: "FreshEntry", linked: true, kind: "clan" } }) };
      }
      if (url.includes("/api/killrace/tiers")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            list: [
              { ign: "AceOne", tier: 1, rank: 1, personalScore: 8.5, games: 15 },
              { ign: "BlendedFour", tier: 4, rank: 12, personalScore: 4.8, games: 5, rankedBlended: true },
              { ign: "FreshEntry", tier: null, isFirstParticipation: true, tierLabel: "첫참가", games: 0 },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/career")) {
        return { ok: true, status: 200, json: async () => ({ players: [{ ign: "AceOne", games: 15, killsPerGame: 4.5, damagePerGame: 400 }] }) };
      }
      if (url.includes("/api/killrace/leaderboard")) {
        return { ok: true, status: 200, json: async () => ({ rules: {}, list: [] }) };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();

  // Formula copy in hub HTML (1:9 canonical + switches)
  assert.match(HUB_HTML, /팀 점수\(팀 딜·치킨·연승\) 1 : 개인\(본인 킬·딜\) 9/);
  assert.match(HUB_HTML, /4\/11\/23\/40\/60\/77\/89\/96%/);
  assert.match(HUB_HTML, /한 번에 한 칸 승급 제한 \(기본 ON\)/);

  // My Tier renders 첫참가 cleanly and NEVER shows 경쟁전 보정 when isFirst is true
  const myTierHtml = h.getEl("myTierBody").innerHTML;
  assert.match(myTierHtml, /FreshEntry/);
  assert.match(myTierHtml, /class="tier-badge first">첫참가<\/span>/);
  assert.equal(myTierHtml.includes("경쟁전 보정"), false, "첫참가 player must NOT show 경쟁전 보정 tag even if rankedBlended flag is present");
  assert.equal(myTierHtml.includes("tnull.webp"), false);

  // Clan tier table includes all 3 players (첫참가 NOT dropped), plus 첫참가 filter pill & 경쟁전 보정 badge
  assert.match(h.getEl("homeTierFilters").innerHTML, /data-tval="first"[^>]*>첫참가 1<\/button>/);
  const homeBody = h.getEl("homeTierBody").innerHTML;
  assert.match(homeBody, /AceOne/);
  assert.match(homeBody, /BlendedFour[\s\S]*?경쟁전 보정/);
  assert.match(homeBody, /FreshEntry/);
  assert.match(homeBody, /class="tier-badge first">첫참가<\/span>/);

  // Filtering by 첫참가 shows ONLY FreshEntry
  h.clickSelector("data-tfilter", "home", { "data-tval": "first" });
  const filteredBody = h.getEl("homeTierBody").innerHTML;
  assert.match(filteredBody, /FreshEntry/);
  assert.equal(filteredBody.includes("AceOne"), false);
  assert.equal(filteredBody.includes("BlendedFour"), false);
});

test("killnaegi-app.html handles 첫참가 & rankedBlended across home tiers, #tier tab, and standing chip without NaN", async () => {
  const hHome = createAppHarness({
    hash: "#home",
    local: { kr_token: "jwt-app" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/me/standing")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            linked: true,
            ign: "NewUser",
            tier: { tier: null, isFirstParticipation: true, tierLabel: "첫참가" },
            leaderboard: null,
          }),
        };
      }
      if (url.includes("/api/killrace/me")) {
        return { ok: true, status: 200, json: async () => ({ member: { ign: "NewUser", linked: true } }) };
      }
      if (url.includes("/api/killrace/tiers?ign=")) {
        return { ok: true, status: 200, json: async () => ({ ign: "NewUser", found: true, tier: null, isFirstParticipation: true, tierLabel: "첫참가" }) };
      }
      if (url.includes("/api/killrace/tiers")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            list: [
              { ign: "TopAce", tier: 1, rank: 1, games: 20 },
              { ign: "RankedMix", tier: 5, rank: 18, games: 3, rankedBlended: true },
              { ign: "NewUser", tier: null, isFirstParticipation: true, tierLabel: "첫참가", games: 0 },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/career")) {
        return { ok: true, status: 200, json: async () => ({ players: [{ ign: "TopAce", games: 20 }] }) };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();

  // Standing chip & Home My Tier show 첫참가 cleanly
  assert.match(hHome.getEl("rankChip").innerHTML, /나는 <b>첫참가<\/b>/);
  assert.match(hHome.getEl("homeMyTierBody").innerHTML, /NewUser · 첫참가/);

  // Home clan tier table keeps NewUser and renders 첫참가 filter & 경쟁전 보정 badge
  assert.match(hHome.getEl("homeTierPills").innerHTML, /data-htier="first"[^>]*>첫참가 1<\/button>/);
  const tbl = hHome.getEl("homeTierBody").innerHTML;
  assert.match(tbl, /htier-tbadge first">첫참가<\/span>/);
  assert.match(tbl, /RankedMix[\s\S]*?경쟁전 보정/);
  assert.equal(tbl.includes("nullT"), false);
  assert.equal(tbl.includes("NaN"), false);

  // #tier tab renders numeric groups + dedicated 첫참가 group with zero NaN티어
  const hTier = createAppHarness({
    hash: "#tier",
    onFetch: async (url) => {
      if (url.includes("/api/killrace/tiers")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            list: [
              { ign: "TopAce", tier: 1, rank: 1, games: 20 },
              { ign: "RankedMix", tier: 5, rank: 18, games: 3, rankedBlended: true },
              { ign: "NewUser", tier: null, isFirstParticipation: true, tierLabel: "첫참가", games: 0 },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/career")) {
        return { ok: true, status: 200, json: async () => ({ players: [{ ign: "TopAce", games: 20 }] }) };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();
  const tierListHtml = hTier.getEl("tierList").innerHTML;
  assert.match(tierListHtml, /TopAce/);
  assert.match(tierListHtml, /RankedMix/);
  assert.match(tierListHtml, /첫참가/);
  assert.match(tierListHtml, /NewUser/);
  assert.equal(tierListHtml.includes("NaN"), false, "#tier tab must never render NaN티어");

  // #board finished event -> renderGradeSummary handles personalScore fallback, rankedBlended, and 첫참가
  const pastEnd = Date.now() - 3600000;
  const hBoard = createAppHarness({
    hash: "#board",
    onFetch: async (url) => {
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ officialSinceEventId: 10, currentId: 12, events: [{ id: 12, name: "11회", start: pastEnd - 7200000, end: pastEnd }] }) };
      }
      if (url.includes("/api/killrace/board")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            eventId: 12,
            past: true,
            event: { id: 12, name: "11회", start: pastEnd - 7200000, end: pastEnd },
            teams: [{ rank: 1, name: "1팀", kills: 15, damage: 2000, chickens: 2, games: 5, total: 51, members: [] }],
          }),
        };
      }
      if (url.includes("/api/killrace/auto/players/12/summary")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            players: [
              { ign: "PureP", relativeTier: 2, tierLabel: "그랜드마스터", kills: 10, damage: 1500, games: 5, chickens: 3, rankedBlended: true },
              { ign: "GradeOnly", grade: 3, gradeLabel: "마스터", kills: 12, avgDmg: 420, games: 4, ptsPerGame: 6.0 },
              { ign: "TierGradeOnly", tierGrade: 5, kills: 5, damage: 1000, games: 4 },
              { ign: "FirstP", relativeTier: null, isFirstParticipation: true, tierLabel: "첫참가", kills: 0, damage: 0, games: 0 },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
    },
  });

  await flushMicrotasks();
  const gradeHtml = hBoard.getEl("boardGrade").innerHTML;
  assert.match(gradeHtml, /개인 점수 · 1~9T 상대평가/);
  assert.match(gradeHtml, /PureP[\s\S]*?2T 그랜드마스터[\s\S]*?경쟁전 보정[\s\S]*?<b>5\.00<\/b>점\/판/);
  assert.equal(gradeHtml.includes("6.20"), false, "renderGradeSummary fallback must exclude chicken bonus");
  // Regression (Blocking #1): grade / tierGrade-only payloads must render their tier & stats, NEVER 첫참가
  assert.match(gradeHtml, /GradeOnly<\/b><span class="gbadge mid">3T 마스터<\/span>[\s\S]*?12킬 · 평균딜 420 · 4판[\s\S]*?<b>6\.00<\/b>점\/판/);
  assert.match(gradeHtml, /TierGradeOnly<\/b><span class="gbadge mid">5T<\/span>[\s\S]*?5킬 · 딜 1,000 · 4판[\s\S]*?<b>3\.75<\/b>점\/판/);
  assert.match(gradeHtml, /FirstP[\s\S]*?gbadge first">첫참가<\/span>[\s\S]*?<b>첫참가<\/b>/);
});

test("killnaegi.html #rules and #faq document canonical 1:9 1~9T tier formula and switches", () => {
  assert.match(APPLY_HTML, /1~9T 티어 산정식 \(팀 1 : 개인 9\)/);
  assert.match(APPLY_HTML, /팀 점수\(팀 딜 · 치킨 · 연승\) 1 : 개인\(본인 킬 · 딜\) 9/);
  assert.match(APPLY_HTML, /본인 킬 \+ 본인 딜 ÷ 100/);
  assert.match(APPLY_HTML, /봇 킬 · 봇 딜 제외/);
  assert.match(APPLY_HTML, /4\/11\/23\/40\/60\/77\/89\/96%/);
  assert.match(APPLY_HTML, /한 번에 한 칸 승급 제한/);
  assert.match(APPLY_HTML, /<summary>티어는 어떻게 매겨지나요\?<\/summary>/);
});
