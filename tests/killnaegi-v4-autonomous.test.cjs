"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const BOARD_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-board.html"), "utf8");
const APP_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-app.html"), "utf8");
const RULES_HTML = fs.readFileSync(path.join(ROOT, "killnaegi.html"), "utf8");

function extractInlineScripts(html) {
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1].trim()) scripts.push(m[1]);
  }
  return scripts;
}

function makeClassList() {
  const set = new Set();
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    contains: (c) => set.has(c),
    toArray: () => Array.from(set),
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
    dataset: {},
    validity: { badInput: false },
    classList: makeClassList(),
    focus() {},
    remove() {},
    contains() { return false; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    setAttribute(k, v) { attrs[k] = String(v); },
    removeAttribute(k) { delete attrs[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
    insertAdjacentHTML() {},
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    _listeners: listeners,
  };
}

function flushMicrotasks() {
  return new Promise((resolve) => setImmediate(() => setImmediate(() => setImmediate(resolve))));
}

function createBoardHarness({ search = "", session = {}, local = {}, onFetch }) {
  const scriptCode = extractInlineScripts(BOARD_HTML)[0];
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(BOARD_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const docListeners = {};
  const document = {
    title: "",
    activeElement: null,
    documentElement: { classList: makeClassList() },
    body: { classList: makeClassList() },
    getElementById: getEl,
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };
  const sessionMap = new Map(Object.entries(session));
  const localMap = new Map(Object.entries(local));
  const makeStorage = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  });
  const sandbox = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    encodeURIComponent, URL, URLSearchParams,
    location: {
      hostname: "localhost",
      origin: "http://localhost:4311",
      pathname: "/killnaegi-board.html",
      search,
      href: "http://localhost:4311/killnaegi-board.html" + search,
    },
    document,
    sessionStorage: makeStorage(sessionMap),
    localStorage: makeStorage(localMap),
    history: { replaceState() {} },
    navigator: {},
    confirm: () => true,
    prompt: () => null,
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    fetch: (url, opts = {}) => onFetch(url, opts),
  };
  vm.runInNewContext(scriptCode, sandbox, { filename: "killnaegi-board.v4.inline.js" });

  function clickAct(act, dataset = {}) {
    const btn = {
      dataset,
      getAttribute: (k) => (k === "data-act" ? act : null),
      closest: (sel) => (sel === "[data-act]" ? btn : null),
      parentNode: { querySelector: () => null },
    };
    (docListeners.click || []).forEach((fn) => fn({ target: btn }));
  }

  return { document, getEl, clickAct };
}

function makeV4Board(overrides = {}) {
  const now = Date.now();
  return Object.assign({
    eventId: 20,
    admin: true,
    serverNow: now,
    updatedAt: new Date(now).toISOString(),
    past: false,
    auto: true,
    running: false,
    timeCutMode: "hard",
    prizePoolKrw: 120000,
    prizeSplitMode: "attainment",
    sheetUrl: "https://docs.google.com/spreadsheets/d/1ABCv4TestSheet/edit",
    verificationSummary: {
      verified: 2,
      diff: 1,
      pending: 1,
      apiOnly: 0,
      diffItems: [
        { team: "알파팀", seq: 2, summary: "킬 팀장 9 vs 봇 8" },
      ],
    },
    lateRevive: "penalty",
    revivePhase: 4,
    boostMode: "none",
    boostSeqs: [],
    boostMul: 1,
    event: {
      id: 20,
      name: "GmI 킬내기 20회",
      season: "official",
      start: now - 30 * 60000,
      end: now + 90 * 60000,
    },
    run: { ok: true, at: now - 60000, games: 2 },
    teams: [
      {
        name: "알파팀",
        rank: 1,
        total: 65,
        liveTotal: 79,
        pendingScore: 14,
        liveProgress: 0.79,
        goal: 100,
        games: 2,
        kills: 15,
        damage: 2800,
        chickens: 1,
        bonus: 0,
        liveToken: "secret-live-tok-999",
        members: [
          { slot: 1, ign: "Alpha1" },
          { slot: 2, ign: "Alpha2" },
          { slot: 3, ign: "Alpha3" },
          { slot: 4, ign: "Alpha4" },
        ],
        rows: [
          { seq: 1, matchId: "m-1", map: "에란겔", startedAt: now - 25 * 60000, place: 1, kills: 10, damage: 1500, dmgPts: 15, chicken: 8, score: 33 },
        ],
        captainReports: [
          { seq: 1, map: "에란겔", kills: 10, damage: 1500, chicken: true, provisionalScore: 33, apiScore: 33, verifyStatus: "VERIFIED" },
          { seq: 2, map: "미라마", kills: 9, damage: 1300, chicken: false, provisionalScore: 22, apiScore: 21, verifyStatus: "DIFF", diffSummary: "킬 팀장 9 vs 봇 8" },
          { seq: 3, map: "태이고", kills: 6, damage: 800, chicken: false, provisionalScore: 14, apiScore: null, verifyStatus: "PENDING_API" },
        ],
        verification: {
          counts: { verified: 1, diff: 1, pending: 1, apiOnly: 0 },
          reports: [
            { seq: 1, map: "에란겔", kills: 10, damage: 1500, chicken: true, provisionalScore: 33, apiScore: 33, verifyStatus: "VERIFIED" },
            { seq: 2, map: "미라마", kills: 9, damage: 1300, chicken: false, provisionalScore: 22, apiScore: 21, verifyStatus: "DIFF", diffSummary: "킬 팀장 9 vs 봇 8" },
            { seq: 3, map: "태이고", kills: 6, damage: 800, chicken: false, provisionalScore: 14, apiScore: null, verifyStatus: "PENDING_API" },
          ],
          diffs: [{ seq: 2, diffSummary: "킬 팀장 9 vs 봇 8" }],
        },
        prizeSplit: {
          mode: "attainment",
          prizePoolKrw: 120000,
          legalCapKrw: 50000,
          hasOverLegalCap: true,
          teamGoal: 100,
          members: [
            { slot: 1, ign: "Alpha1", tier: 2, quotaPts: 40, kills: 12, damage: 1600, deaths: 0, chickenShare: 2, contrib: 60, attainment: 1.5, attainmentPct: 150, attainmentCapped: true, sharePct: 45.0, prizeKrw: 54000, overLegalCap: true },
            { slot: 2, ign: "Alpha2", tier: 4, quotaPts: 30, kills: 5, damage: 800, deaths: 1, chickenShare: 2, contrib: 15, attainment: 0.50, attainmentPct: 50, attainmentCapped: false, sharePct: 30.0, prizeKrw: 36000, overLegalCap: false },
            { slot: 3, ign: "Alpha3", tier: 6, quotaPts: 20, kills: 3, damage: 400, deaths: 1, chickenShare: 2, contrib: 9, attainment: 0.45, attainmentPct: 45, attainmentCapped: "true", sharePct: 15.0, prizeKrw: 18000, overLegalCap: false },
            { slot: 4, ign: "Alpha4", tier: 8, quotaPts: 10, kills: 1, damage: 200, deaths: 0, chickenShare: 2, contrib: 5, attainment: 0.50, attainmentPct: 50, sharePct: 10.0, prizeKrw: 12000, overLegalCap: false },
          ],
        },
      },
    ],
    hostLog: [],
  }, overrides);
}

function createAppHarness({ hash = "#home", local = {}, session = {}, onFetch }) {
  const scripts = extractInlineScripts(APP_HTML);
  assert.ok(scripts.length >= 2, "killnaegi-app.html should have guard + main scripts");
  const mainScript = scripts[scripts.length - 1];

  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(APP_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };

  const docListeners = {};
  const winListeners = {};
  const document = {
    readyState: "complete",
    documentElement: { classList: makeClassList() },
    body: { classList: makeClassList() },
    getElementById: getEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };

  const localMap = new Map(Object.entries(local));
  const sessionMap = new Map(Object.entries(session));
  const makeStorage = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  });

  const location = {
    hostname: "localhost",
    origin: "http://localhost:4311",
    pathname: "/killnaegi-app.html",
    search: "",
    hash,
    href: "http://localhost:4311/killnaegi-app.html" + hash,
  };

  const windowObj = {
    location,
    document,
    knReady: false,
    knOops: () => {},
    addEventListener(type, fn) {
      if (!winListeners[type]) winListeners[type] = [];
      winListeners[type].push(fn);
    },
    scrollTo() {},
    open() {},
    matchMedia: () => ({ matches: true }),
    requestIdleCallback: () => {},
  };

  const sandbox = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    Uint8Array, encodeURIComponent, URL, URLSearchParams,
    window: windowObj,
    location,
    document,
    localStorage: makeStorage(localMap),
    sessionStorage: makeStorage(sessionMap),
    history: { replaceState() {} },
    navigator: {},
    confirm: () => true,
    prompt: () => null,
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    AbortController: undefined,
    Image: function () {},
    fetch: (url, opts = {}) => onFetch(url, opts),
  };

  vm.runInNewContext(mainScript, sandbox, { filename: "killnaegi-app.v4.inline.js" });

  function clickAuto(act, attrs = {}) {
    const btn = {
      getAttribute: (k) => (k === "data-auto" ? act : (attrs[k] ?? null)),
      closest: (sel) => (sel === "[data-auto]" ? btn : null),
    };
    const ls = getEl("v-home")._listeners.click || [];
    ls.forEach((fn) => fn({ target: btn }));
  }

  function clickCap(act, attrs = {}) {
    const btn = {
      getAttribute: (k) => (k === "data-cap-act" ? act : (attrs[k] ?? null)),
      closest: (sel) => (sel === "[data-cap-act]" ? btn : null),
    };
    (docListeners.click || []).forEach((fn) => fn({ target: btn }));
  }

  function clickTeam(teamName) {
    const btn = {
      getAttribute: (k) => (k === "data-team" ? teamName : null),
      closest: (sel) => (sel === "[data-team]" ? btn : null),
    };
    const ls = getEl("standings")._listeners.click || [];
    ls.forEach((fn) => fn({ target: btn }));
  }

  return { sandbox, document, getEl, clickAuto, clickCap, clickTeam };
}

test("all inline <script> blocks in killnaegi-app.html, killnaegi-board.html, and killnaegi.html pass node --check", () => {
  for (const [name, html] of [
    ["killnaegi-app.html", APP_HTML],
    ["killnaegi-board.html", BOARD_HTML],
    ["killnaegi.html", RULES_HTML],
  ]) {
    const scripts = extractInlineScripts(html);
    assert.ok(scripts.length >= 1, `${name} should have at least one inline script`);
    scripts.forEach((code, idx) => {
      assert.doesNotThrow(() => new Function(code), `${name} script[${idx}] should parse`);
      const tmp = path.join(os.tmpdir(), `gmi-v4-check-${name}-${idx}-${process.pid}.js`);
      try {
        fs.writeFileSync(tmp, code, "utf8");
        execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
      } finally {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      }
    });
  }
});

test("killnaegi-board.html ?obs=1 mode is 100% sacred (zero v4 chips, pending scores, DIFF warnings, prizeSplit, sheetUrl, t25-warn, or tokens)", async () => {
  // CSS check: body.obs explicitly hides all new v4/v4.1 classes and IDs
  for (const sel of [".cap-pend", ".cap-diff", ".v4-chip", ".prize-tbl", ".prize-att-cap", ".cap-verify", "#t25Warn", ".t25-warn"]) {
    assert.ok(
      BOARD_HTML.includes(`body.obs ${sel}`),
      `body.obs CSS rule must explicitly hide ${sel}`
    );
  }

  for (const past of [false, true]) {
    const harness = createBoardHarness({
      search: "?obs=1&host=1",
      session: { kn_host: "host-secret" },
      onFetch: async (url) => {
        if (url.includes("/api/killrace/events")) {
          return { ok: true, status: 200, json: async () => ({ currentId: 20, officialSinceEventId: 10, events: [] }) };
        }
        return { ok: true, status: 200, json: async () => makeV4Board({ admin: false, past }) };
      },
    });
    await flushMicrotasks();

    // Try clicking team toggle in obs mode — detail must still NOT render
    harness.clickAct("toggle", { team: "알파팀" });

    const chipsHtml = harness.getEl("chips").innerHTML;
    const standingsHtml = harness.getEl("standings").innerHTML;
    const combined = chipsHtml + "\n" + standingsHtml;

    for (const forbidden of [
      "cap-pend",
      "cap-diff",
      "v4-chip",
      "prize-tbl",
      "cap-verify",
      "2시간 하드 컷",
      "동주 시트지",
      "docs.google.com",
      "secret-live-tok",
      "검증 차이",
      "팀장 +14점",
      "API검증",
      "5만원 상한",
      "150% 상한",
      "prize-att-cap",
    ]) {
      assert.equal(combined.includes(forbidden), false, `?obs=1 (past=${past}) must NOT leak "${forbidden}"`);
    }

    // Confirmed pure total (65) must remain untouched (not liveTotal 79)
    assert.match(standingsHtml, /class="total">65<\/span>/);
  }
});

test("killnaegi-board.html non-OBS mode renders v4 chips, pending score, DIFF warnings, prizeSplit, verification, and sends camelCase v4Config", async () => {
  const posts = [];
  const harness = createBoardHarness({
    search: "?host=1",
    session: { kn_host: "host-key" },
    local: { kn_host_by: "진행자B" },
    onFetch: async (url, opts) => {
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ currentId: 20, officialSinceEventId: 10, events: [] }) };
      }
      if (url.includes("/api/killrace/board/admin")) {
        const body = JSON.parse(opts.body);
        posts.push(body);
        return { ok: true, status: 200, json: async () => ({ ok: true, changed: true }) };
      }
      return { ok: true, status: 200, json: async () => makeV4Board() };
    },
  });

  await flushMicrotasks();

  const chipsHtml = harness.getEl("chips").innerHTML;
  assert.match(chipsHtml, /⏱ 2시간 하드 컷 \(노래방룰 없음\)/);
  assert.match(chipsHtml, /검증 ✅2 · 🔄1 · ⚠️1/);
  assert.match(chipsHtml, /href="https:\/\/docs\.google\.com\/spreadsheets\/d\/1ABCv4TestSheet\/edit"/);
  assert.match(chipsHtml, /📋 동주 시트지/);

  // Non-OBS team row shows cap-pend & cap-diff while keeping .total = 65
  let standingsHtml = harness.getEl("standings").innerHTML;
  assert.match(standingsHtml, /class="total">65<\/span>/);
  assert.match(standingsHtml, /class="cap-pend">🔄 팀장 \+14점 대기 \(실시간 합 79\)<\/span>/);
  assert.match(standingsHtml, /class="cap-diff">⚠️ 검증 차이 1건<\/span>/);

  // Host mismatch warning box shows verificationSummary.diffItems
  const mismatchHtml = harness.getEl("hostMismatch").innerHTML;
  assert.equal(harness.getEl("hostMismatch").hidden, false);
  assert.match(mismatchHtml, /팀장↔봇 검증 차이: 알파팀 2판 \(킬 팀장 9 vs 봇 8\)/);

  // Expand team detail -> prizeSplit table & captain verification list
  harness.clickAct("toggle", { team: "알파팀" });
  standingsHtml = harness.getEl("standings").innerHTML;
  assert.match(standingsHtml, /class="prize-tbl"/);
  assert.match(standingsHtml, /Alpha1/);
  assert.match(standingsHtml, /54,000원/);
  assert.match(standingsHtml, /⚠️ 5만원 상한/);
  assert.match(standingsHtml, /150%<span class="prize-att-cap">150% 상한<\/span>/);
  assert.equal((standingsHtml.match(/prize-att-cap/g) || []).length, 1, "150% 상한 note should appear strictly for attainmentCapped === true");
  assert.match(standingsHtml, /class="cap-verify"/);
  assert.match(standingsHtml, /✅ API검증/);
  assert.match(standingsHtml, /🔄 API대기/);
  assert.match(standingsHtml, /⚠️ 차이감지/);
  assert.match(standingsHtml, /킬 팀장 9 vs 봇 8/);

  // Host v4Config save sends strictly camelCase keys
  harness.getEl("v4TimeCutMode").value = "hard";
  harness.getEl("v4PrizePool").value = "40000";
  harness.getEl("v4PrizeSplitMode").value = "hybrid";
  harness.getEl("v4SheetUrl").value = "https://docs.google.com/spreadsheets/d/2NEW/edit";
  harness.clickAct("v4ConfigSave");
  await flushMicrotasks();

  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0], {
    action: "v4Config",
    event: 20,
    timeCutMode: "hard",
    prizePoolKrw: 40000,
    prizeSplitMode: "hybrid",
    sheetUrl: "https://docs.google.com/spreadsheets/d/2NEW/edit",
    by: "진행자B",
  });
  for (const snake of ["time_cut_mode", "prize_pool_krw", "prize_split_mode", "sheet_url"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(posts[0], snake), false, `must not send ${snake}`);
  }

  // Rejects unsafe non-Google-Sheets sheetUrl client-side
  harness.getEl("v4SheetUrl").value = "javascript:alert(1)";
  harness.clickAct("v4ConfigSave");
  await flushMicrotasks();
  assert.equal(posts.length, 1, "unsafe sheetUrl must be blocked before POST");
  assert.match(harness.getEl("v4CfgMsg").textContent, /https:\/\/docs\.google\.com\/spreadsheets\//);
});

test("killnaegi-app.html playerQuotaText recognizes quotaPts & quotaKills FIRST", () => {
  const mainScript = extractInlineScripts(APP_HTML)[extractInlineScripts(APP_HTML).length - 1];
  const fnMatch = mainScript.match(/function playerQuotaText\(m\)\s*\{[\s\S]*?\r?\n  \}/);
  assert.ok(fnMatch, "killnaegi-app.html must define playerQuotaText(m)");
  const playerQuotaText = new Function(fnMatch[0] + "\nreturn playerQuotaText;")();

  assert.equal(playerQuotaText({ quotaPts: 42, quotaKills: 18 }), "목표 42점 · 약 18킬");
  assert.equal(playerQuotaText({ quotaPts: 35, quota: 10, quotaKills: 15, targetKills: 5 }), "목표 35점 · 약 15킬");
  assert.equal(playerQuotaText({ quotaPts: 22 }), "목표 22점 · 약 10킬");
  assert.equal(playerQuotaText({}), "");
});

test("killnaegi-app.html open form, 8+ launch-now button, captain report & prizeSplit work with strict camelCase", async () => {
  const requests = [];
  let sessionMode = "idle";

  const makeSession = () => {
    const now = Date.now();
    if (sessionMode === "idle") {
      return { canOpen: true, serverNow: now, session: { status: "scheduled" } };
    }
    if (sessionMode === "open_6") {
      return {
        canOpen: true,
        serverNow: now,
        session: {
          id: "s-1",
          status: "open",
          startAt: now + 15 * 60000,
          endAt: now + 135 * 60000,
          timeCutMode: "hard",
          prizePoolKrw: 40000,
          prizeSplitMode: "attainment",
          sheetUrl: "https://docs.google.com/spreadsheets/d/1SHEET/edit",
          counts: { confirmed: 6, checkedIn: 2, waiting: 0 },
          entries: [],
        },
      };
    }
    if (sessionMode === "open_8") {
      return {
        canOpen: true,
        serverNow: now,
        session: {
          id: "s-1",
          status: "open",
          startAt: now + 15 * 60000,
          endAt: now + 135 * 60000,
          timeCutMode: "hard",
          prizePoolKrw: 40000,
          prizeSplitMode: "attainment",
          sheetUrl: "https://docs.google.com/spreadsheets/d/1SHEET/edit",
          counts: { confirmed: 8, checkedIn: 4, waiting: 1 },
          entries: [],
        },
      };
    }
    return {
      canOpen: true,
      serverNow: now,
      myCaptainToken: "cap-live-header-token",
      session: {
        id: "s-1",
        eventId: 20,
        status: "live",
        startAt: now - 20 * 60000,
        endAt: now + 100 * 60000,
        timeCutMode: "hard",
        prizePoolKrw: 120000,
        prizeSplitMode: "attainment",
        sheetUrl: "https://docs.google.com/spreadsheets/d/1ABCv4TestSheet/edit",
        counts: { confirmed: 8, checkedIn: 8, waiting: 0 },
        teams: [
          {
            name: "알파팀",
            goal: 100,
            members: [
              { slot: 1, ign: "Alpha1", tier: 2, quotaPts: 40, quotaKills: 18 },
              { slot: 2, ign: "Alpha2", tier: 4, quotaPts: 30, quotaKills: 13 },
              { slot: 3, ign: "Alpha3", tier: 6, quotaPts: 20, quotaKills: 9 },
              { slot: 4, ign: "Alpha4", tier: 8, quotaPts: 10, quotaKills: 4 },
            ],
          },
        ],
      },
    };
  };

  const harness = createAppHarness({
    hash: "#home",
    local: { kr_token: "user-jwt-token" },
    onFetch: async (url, opts = {}) => {
      requests.push({ url, method: opts.method || "GET", headers: opts.headers || {}, body: opts.body ? JSON.parse(opts.body) : null });
      if (url.includes("/api/killrace/auto/session")) return { ok: true, status: 200, json: async () => makeSession() };
      if (url.includes("/api/killrace/auto/open")) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      if (url.includes("/api/killrace/auto/launch")) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      if (url.includes("/api/killrace/captain/report")) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      if (url.includes("/api/killrace/captain/sheet-import")) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      if (url.includes("/api/killrace/board")) return { ok: true, status: 200, json: async () => makeV4Board() };
      if (url.includes("/api/killrace/apply")) return { ok: true, status: 200, json: async () => ({ closed: false, count: 8, cap: 20 }) };
      if (url.includes("/api/killrace/events")) return { ok: true, status: 200, json: async () => ({ currentId: 20, officialSinceEventId: 10, events: [] }) };
      if (url.includes("/api/killrace/leaderboard")) return { ok: true, status: 200, json: async () => ({ list: [], rules: {} }) };
      if (url.includes("/api/killrace/switches")) return { ok: true, status: 200, json: async () => ({ switches: {} }) };
      if (url.includes("/api/killrace/me/standing")) return { ok: true, status: 200, json: async () => ({ linked: false }) };
      if (url.includes("/api/killrace/me")) return { ok: true, status: 200, json: async () => ({ member: { ign: "Alpha1" } }) };
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();

  // 1) Idle -> toggle open form and verify v4 fields (상금 0 · 벌칙만) + POST /auto/open payload
  harness.clickAuto("open-toggle");
  const openHtml = harness.getEl("autoBody").innerHTML;
  assert.match(openHtml, /⏱ 딱 2시간 하드 컷 \(노래방룰 폐지\)/);
  assert.match(openHtml, /상금 0원 · 벌칙만 운영/);
  assert.equal(openHtml.includes('id="autoOpenPrizePool"'), false, "prize pool input must be removed under 상금 0 · 벌칙만");
  assert.equal(openHtml.includes('id="autoOpenPrizeSplit"'), false, "prize split select must be removed under 상금 0 · 벌칙만");
  assert.match(openHtml, /id="autoOpenSheetUrl"/);

  harness.getEl("autoOpenStart").value = "+15m";
  harness.getEl("autoOpenPenalty").value = "none";
  harness.getEl("autoOpenSheetUrl").value = "https://docs.google.com/spreadsheets/d/1SHEET/edit";
  harness.clickAuto("open-submit");
  await flushMicrotasks();

  const openReq = requests.find((r) => r.url.includes("/api/killrace/auto/open"));
  assert.ok(openReq, "should POST /api/killrace/auto/open");
  assert.equal(openReq.body.durationMin, 120);
  assert.equal(openReq.body.scoring, "race");
  assert.equal(openReq.body.timeCutMode, "hard");
  assert.equal(openReq.body.prizePoolKrw, 0);
  assert.equal(openReq.body.sheetUrl, "https://docs.google.com/spreadsheets/d/1SHEET/edit");

  // 2) Open with 6 players -> shows helper, NOT launch-now button
  sessionMode = "open_6";
  harness.clickAuto("open-toggle"); // trigger re-fetch via open-submit or direct reload
  const harness6 = createAppHarness({
    hash: "#home",
    local: { kr_token: "user-jwt-token" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/auto/session")) return { ok: true, status: 200, json: async () => makeSession() };
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });
  await flushMicrotasks();
  assert.match(harness6.getEl("autoBody").innerHTML, /8명 이상 모이면 바로 시작할 수 있어요 \(현재 6\/8명\)/);
  assert.equal(harness6.getEl("autoBody").innerHTML.includes('data-auto="launch-now"'), false);

  // 3) Open with 8+ players -> renders launch-now button and POSTs /auto/launch
  sessionMode = "open_8";
  const launchReqs = [];
  const harness8 = createAppHarness({
    hash: "#home",
    local: { kr_token: "user-jwt-token" },
    onFetch: async (url, opts = {}) => {
      if (url.includes("/api/killrace/auto/launch")) {
        launchReqs.push(JSON.parse(opts.body));
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes("/api/killrace/auto/session")) return { ok: true, status: 200, json: async () => makeSession() };
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });
  await flushMicrotasks();
  assert.match(harness8.getEl("autoBody").innerHTML, /data-auto="launch-now"/);
  assert.match(harness8.getEl("autoBody").innerHTML, /🚀 지금 팀 밸런싱 &amp; 2시간 시작 \(4:4 \/ 4:4:4\)/);
  harness8.clickAuto("launch-now");
  await flushMicrotasks();
  assert.equal(launchReqs.length, 1);
  assert.deepEqual(launchReqs[0], {
    onlyCheckedIn: false,
    timeCutMode: "hard",
    prizePoolKrw: 0,
    sheetUrl: "https://docs.google.com/spreadsheets/d/1SHEET/edit",
  });

  // 4) Live mode -> renders personal quotaPts, prizeSplit, and captain report panel
  sessionMode = "live";
  const capReqs = [];
  const harnessLive = createAppHarness({
    hash: "#home",
    local: { kr_token: "user-jwt-token" },
    onFetch: async (url, opts = {}) => {
      if (url.includes("/api/killrace/captain/")) {
        capReqs.push({ url, method: opts.method, headers: opts.headers || {}, body: JSON.parse(opts.body) });
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes("/api/killrace/auto/session")) return { ok: true, status: 200, json: async () => makeSession() };
      if (url.includes("/api/killrace/board")) return { ok: true, status: 200, json: async () => makeV4Board() };
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });
  await flushMicrotasks();
  const liveBody = harnessLive.getEl("autoBody").innerHTML;
  assert.match(liveBody, /목표 40점 · 약 18킬/);
  assert.match(liveBody, /📝 팀장 실시간 기록 &amp; 봇 자동 검증/);
  assert.match(liveBody, /✅ API검증/);
  assert.match(liveBody, /🔄 API대기/);
  assert.match(liveBody, /⚠️ 차이감지/);
  assert.match(liveBody, /개인 할당 달성 현황/);
  assert.match(liveBody, /상금 0원 · 벌칙만/);
  assert.equal(liveBody.includes("54,000원"), false, "prize KRW must NOT render in killnaegi-app.html under 상금 0");
  assert.equal(liveBody.includes("150% 상한"), false, "150% cap must NOT render in killnaegi-app.html under 상금 0");
  assert.equal(liveBody.includes("차등 상금 분배"), false, "differential prize split must NOT render in killnaegi-app.html");
  assert.match(liveBody, /\/api\/killrace\/captain\/sheet-export\?event=20&amp;format=csv/);
  // Token MUST NOT leak into DOM HTML
  assert.equal(liveBody.includes("cap-live-header-token"), false, "myCaptainToken must never appear in DOM HTML");

  // Submit captain report -> uses x-live-token header, NEVER query string
  harnessLive.getEl("homeCapTeam").value = "알파팀";
  harnessLive.getEl("homeCapSeq").value = "4";
  harnessLive.getEl("homeCapMap").value = "에란겔";
  harnessLive.getEl("homeCapChicken").checked = true;
  harnessLive.clickCap("submit", { "data-cap-prefix": "home", "data-event": "20" });
  await flushMicrotasks();

  assert.equal(capReqs.length, 1);
  assert.equal(capReqs[0].method, "POST");
  assert.equal(capReqs[0].url.includes("token="), false, "live token must NEVER be in query string");
  assert.equal(capReqs[0].headers["x-live-token"], "cap-live-header-token");
  assert.equal(capReqs[0].body.eventId, 20);
  assert.equal(capReqs[0].body.teamName, "알파팀");
  assert.equal(capReqs[0].body.seq, 4);
  assert.equal(capReqs[0].body.chicken, true);
  assert.equal(capReqs[0].body.source, "app");

  // Sheet import + delete report
  harnessLive.getEl("homeCapTsv").value = "1\t에란겔\t5\t3\t2\t0\tTRUE";
  harnessLive.clickCap("import", { "data-cap-prefix": "home", "data-event": "20" });
  await flushMicrotasks();
  assert.equal(capReqs.length, 2);
  assert.match(capReqs[1].url, /\/api\/killrace\/captain\/sheet-import$/);
  assert.equal(capReqs[1].body.teamName, "알파팀");

  harnessLive.clickCap("delete", { "data-cap-prefix": "home", "data-event": "20", "data-team": "알파팀", "data-seq": "3" });
  await flushMicrotasks();
  assert.equal(capReqs.length, 3);
  assert.equal(capReqs[2].method, "DELETE");
  assert.deepEqual(capReqs[2].body, { eventId: 20, teamName: "알파팀", seq: 3 });

  // 5) #board tab -> renders timeCutMode chip, captain panel, team pendingScore, and expanded prizeSplit box
  const harnessBoard = createAppHarness({
    hash: "#board",
    local: { kr_token: "user-jwt-token" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/board")) return { ok: true, status: 200, json: async () => makeV4Board() };
      if (url.includes("/api/killrace/events")) return { ok: true, status: 200, json: async () => ({ currentId: 20, officialSinceEventId: 10, events: [] }) };
      if (url.includes("/api/killrace/tiers")) return { ok: true, status: 200, json: async () => ({ list: [] }) };
      return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
    },
  });
  await flushMicrotasks();
  assert.match(harnessBoard.getEl("rChips").innerHTML, /⏱ 2시간 하드 컷 \(노래방룰 없음\)/);
  assert.match(harnessBoard.getEl("rChips").innerHTML, /상금 0 · 벌칙만/);
  assert.equal(harnessBoard.getEl("rChips").innerHTML.includes("120,000원"), false);
  assert.equal(harnessBoard.getEl("boardCapWrap").hidden, false);
  assert.match(harnessBoard.getEl("boardCapWrap").innerHTML, /📝 팀장 실시간 기록 &amp; 봇 자동 검증/);
  assert.match(harnessBoard.getEl("standings").innerHTML, /🔄 팀장 \+14점 대기 \(실시간 79\)/);
  harnessBoard.clickTeam("알파팀");
  assert.match(harnessBoard.getEl("standings").innerHTML, /개인 할당 달성 현황/);
  assert.match(harnessBoard.getEl("standings").innerHTML, /상금 0원 · 벌칙만/);
  assert.equal(harnessBoard.getEl("standings").innerHTML.includes("5만원 상한"), false);
  assert.equal(harnessBoard.getEl("standings").innerHTML.includes("150% 상한"), false);
});

test("killnaegi.html #rules includes canonical v4 rules while preserving parser selectors", () => {
  assert.match(RULES_HTML, /8명 이상 매일 자율 개최/);
  assert.match(RULES_HTML, /마감 시간 룰 \(time_cut_mode\)/);
  assert.match(RULES_HTML, /안 1: 노래방룰 복구/);
  assert.match(RULES_HTML, /안 2: 도중 컷\(하드 컷\)/);
  assert.match(RULES_HTML, /티어 할당제 &amp; 무상금 벌칙전 \(상금 0 · 벌칙만\)/);
  assert.match(RULES_HTML, /팀장 실시간 입력\(🟡 잠정\) ↔ 봇 자동 확정\(🟢 덮어쓰기\)/);
  assert.match(RULES_HTML, /class="pen-row"/);
  assert.match(RULES_HTML, /class="drop-list"/);
});

test("killnaegi-board.html v4.1 T-25m hard cutoff warning renders only in normal mode when hard & <=25m & not all reached, and NEVER in ?obs=1", async () => {
  const runCase = async ({ search = "", timeCutMode = "hard", remainMin = 18, past = false, allReached = false }) => {
    const now = Date.now();
    const base = makeV4Board({
      admin: false,
      past,
      timeCutMode,
      serverNow: now,
      event: {
        id: 20,
        name: "GmI 킬내기 20회",
        season: "official",
        start: now - 102 * 60000,
        end: now + remainMin * 60000,
      },
    });
    if (allReached) {
      base.teams = base.teams.map((t) => Object.assign({}, t, { reachedAt: now - 5 * 60000, total: t.goal }));
    }
    const harness = createBoardHarness({
      search,
      onFetch: async (url) => {
        if (url.includes("/api/killrace/events")) {
          return { ok: true, status: 200, json: async () => ({ currentId: 20, officialSinceEventId: 10, events: [] }) };
        }
        return { ok: true, status: 200, json: async () => base };
      },
    });
    await flushMicrotasks();
    return harness.getEl("t25Warn");
  };

  // 1) Normal mode + hard + T-18m -> renders warning
  const warn18 = await runCase({ search: "", timeCutMode: "hard", remainMin: 18 });
  assert.equal(warn18.hidden, false);
  assert.equal(
    warn18.textContent,
    "⚠️ 마감 18분 전 (2시간 하드 컷) — 지금 새 판 큐를 돌리면 치킨 시 2시간 초과로 집계에서 빠질 수 있어요. 빠른 교전 위주 막판 추천!"
  );

  // 2) start_only + T-18m -> hidden
  const startOnly = await runCase({ search: "", timeCutMode: "start_only", remainMin: 18 });
  assert.equal(startOnly.hidden, true);
  assert.equal(startOnly.textContent, "");

  // 3) hard + T-45m -> hidden
  const warn45 = await runCase({ search: "", timeCutMode: "hard", remainMin: 45 });
  assert.equal(warn45.hidden, true);
  assert.equal(warn45.textContent, "");

  // 4) hard + T-18m + all teams reached goal -> hidden
  const reached = await runCase({ search: "", timeCutMode: "hard", remainMin: 18, allReached: true });
  assert.equal(reached.hidden, true);
  assert.equal(reached.textContent, "");

  // 5) hard + T-18m + past -> hidden
  const pastCase = await runCase({ search: "", timeCutMode: "hard", remainMin: 18, past: true });
  assert.equal(pastCase.hidden, true);
  assert.equal(pastCase.textContent, "");

  // 6) ?obs=1 + hard + T-18m -> NEVER renders
  const obsCase = await runCase({ search: "?obs=1", timeCutMode: "hard", remainMin: 18 });
  assert.equal(obsCase.hidden, true);
  assert.equal(obsCase.textContent, "");
});

test("killnaegi-app.html v4.1 hides public rookie stigma badge, keeps strict voiceUrl deep-link, /등록계 10s guide, and T-25m warning", async () => {
  const now = Date.now();

  // Unused .rookie-tag CSS must not exist in killnaegi-app.html
  assert.equal(APP_HTML.includes(".rookie-tag"), false, "killnaegi-app.html must not contain .rookie-tag CSS");

  // 1) Live session at T-18m with isRookie: true in entries & teams + valid/invalid voiceUrl
  const harnessLive = createAppHarness({
    hash: "#home",
    local: { kr_token: "user-jwt-token" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/auto/session")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            serverNow: now,
            session: {
              id: "s-41",
              eventId: 21,
              status: "live",
              startAt: now - 102 * 60000,
              endAt: now + 18 * 60000,
              timeCutMode: "hard",
              counts: { confirmed: 8, checkedIn: 8, waiting: 0 },
              entries: [
                { pubgName: "Rookie45", tier: 7, source: "app", checkedIn: true, isRookie: true },
                { pubgName: "Veteran1", tier: 2, source: "discord", checkedIn: true, isRookie: false },
                { pubgName: "StringFlag", tier: 5, source: "app", checkedIn: true, isRookie: "true" },
              ],
              teams: [
                {
                  name: "1팀",
                  goal: 100,
                  voiceChannel: "SQUAD 1",
                  voiceUrl: "https://discord.com/channels/123456789012345678/987654321098765432",
                  members: [
                    { slot: 1, ign: "Veteran1", tier: 2, quotaPts: 40, quotaKills: 18, isRookie: false },
                    { slot: 2, ign: "Rookie45", tier: 7, quotaPts: 18, quotaKills: 8, isRookie: true },
                  ],
                },
                {
                  name: "2팀",
                  goal: 100,
                  voiceChannel: "SQUAD 2",
                  voiceUrl: "javascript:alert(1)",
                  members: [{ slot: 1, ign: "SafeUser", tier: 4, quotaPts: 28, quotaKills: 12 }],
                },
                {
                  name: "3팀",
                  goal: 100,
                  voiceChannel: "SQUAD 3",
                  voiceUrl: "https://evil.example/channels/123456789012345678/987654321098765432",
                  members: [{ slot: 1, ign: "OtherUser", tier: 5, quotaPts: 24, quotaKills: 10 }],
                },
              ],
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });
  await flushMicrotasks();

  const liveHtml = harnessLive.getEl("autoBody").innerHTML;

  // T-18m warning rendered
  assert.match(
    liveHtml,
    /<div class="t25-warn" role="alert">⚠️ 마감 18분 전 · 지금 큐 돌리면 치킨 시 2시간 초과로 집계 제외될 수 있어요!<\/div>/
  );

  // Public rookie stigma badge (🐣 첫 참가 / .rookie-tag) must NEVER render publicly even when isRookie: true
  assert.equal(liveHtml.includes("rookie-tag"), false, "killnaegi-app.html must NOT render .rookie-tag publicly");
  assert.equal(liveHtml.includes("🐣 첫 참가"), false, "killnaegi-app.html must NOT render public 🐣 첫 참가 badge in chips or teams");
  assert.match(liveHtml, /Rookie45/);
  assert.match(liveHtml, /7T Rookie45<\/span>/);

  // Valid Discord voiceUrl renders clickable 1-tap link
  assert.match(
    liveHtml,
    /<a class="atag voice voice-link" href="https:\/\/discord\.com\/channels\/123456789012345678\/987654321098765432" target="_blank" rel="noopener noreferrer">🔊 SQUAD 1 입장 ↗<\/a>/
  );

  // Invalid / malicious voiceUrls fall back to static non-clickable pills
  assert.match(liveHtml, /<span class="atag voice">🔊 SQUAD 2<\/span>/);
  assert.match(liveHtml, /<span class="atag voice">🔊 SQUAD 3<\/span>/);
  assert.equal(liveHtml.includes("javascript:"), false, "must reject javascript: voiceUrl");
  assert.equal(liveHtml.includes("evil.example"), false, "must reject non-Discord voiceUrl");

  // 2) T-18m with start_only or T-45m with hard -> NO .t25-warn
  for (const cfg of [
    { timeCutMode: "start_only", remainMin: 18 },
    { timeCutMode: "hard", remainMin: 45 },
  ]) {
    const hNoWarn = createAppHarness({
      hash: "#home",
      local: { kr_token: "user-jwt-token" },
      onFetch: async (url) => {
        if (url.includes("/api/killrace/auto/session")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              serverNow: now,
              session: {
                id: "s-42",
                status: "live",
                startAt: now - 60 * 60000,
                endAt: now + cfg.remainMin * 60000,
                timeCutMode: cfg.timeCutMode,
                counts: { confirmed: 8, checkedIn: 8, waiting: 0 },
                teams: [],
              },
            }),
          };
        }
        return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
      },
    });
    await flushMicrotasks();
    assert.equal(
      hNoWarn.getEl("autoBody").innerHTML.includes("t25-warn"),
      false,
      `should NOT render t25-warn for timeCutMode=${cfg.timeCutMode}, remainMin=${cfg.remainMin}`
    );
  }

  // 3) POST /auto/signup fails with no_registered_steam -> renders 10-second onboarding guide card, cleared on success
  let signupAttempt = 0;
  const harnessReg = createAppHarness({
    hash: "#home",
    local: { kr_token: "user-jwt-token" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/auto/session")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            serverNow: now,
            session: {
              id: "s-43",
              status: "open",
              startAt: now + 15 * 60000,
              endAt: now + 135 * 60000,
              timeCutMode: "hard",
              counts: { confirmed: 4, checkedIn: 0, waiting: 0 },
              entries: [],
            },
          }),
        };
      }
      if (url.includes("/api/killrace/auto/signup")) {
        signupAttempt++;
        if (signupAttempt === 1) {
          return {
            ok: false,
            status: 400,
            json: async () => ({ error: { code: "no_registered_steam" } }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });
  await flushMicrotasks();

  // Before signup: no guide card
  assert.equal(harnessReg.getEl("autoBody").innerHTML.includes("autoRegGuide"), false);

  // First signup fails with no_registered_steam -> renders onboarding card
  harnessReg.clickAuto("signup", { "data-role": "confirmed" });
  await flushMicrotasks();
  const guideHtml = harnessReg.getEl("autoBody").innerHTML;
  assert.match(guideHtml, /id="autoRegGuide"/);
  assert.match(guideHtml, /🐣 첫 참가 · 스팀 닉 10초 등록 안내/);
  assert.match(guideHtml, /\/등록계 스팀 &lt;본인스팀닉&gt;/);
  assert.match(guideHtml, /href="https:\/\/discord\.gg\/YfZD8d22wJ"/);
  assert.match(guideHtml, /GmI 디스코드 열기/);

  // Second signup succeeds -> onboarding card is cleared
  harnessReg.clickAuto("signup", { "data-role": "confirmed" });
  await flushMicrotasks();
  assert.equal(harnessReg.getEl("autoBody").innerHTML.includes("autoRegGuide"), false);
});
