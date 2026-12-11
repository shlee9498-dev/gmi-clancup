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
  return {
    id,
    value: "",
    innerHTML: "",
    textContent: "",
    hidden: false,
    disabled: false,
    className: "",
    dataset: {},
    validity: { badInput: false },
    classList: makeClassList(),
    focus() {},
    contains() { return false; },
    querySelector() { return null; },
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    _listeners: listeners,
  };
}

function flushMicrotasks() {
  return new Promise((resolve) => setImmediate(() => setImmediate(resolve)));
}

function createBoardHarness({ search = "", session = {}, local = {}, onFetch }) {
  const scripts = extractInlineScripts(BOARD_HTML);
  assert.equal(scripts.length, 1, "killnaegi-board.html should have one inline script");
  const scriptCode = scripts[0];

  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(BOARD_HTML)) !== null) {
    elements.set(m[1], makeElement(m[1]));
  }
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

  const href = "http://localhost:4311/killnaegi-board.html" + search;
  const location = {
    hostname: "localhost",
    origin: "http://localhost:4311",
    pathname: "/killnaegi-board.html",
    search,
    href,
  };

  const intervals = [];
  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    RegExp,
    Promise,
    Error,
    isFinite,
    encodeURIComponent,
    URL,
    URLSearchParams,
    location,
    document,
    sessionStorage: makeStorage(sessionMap),
    localStorage: makeStorage(localMap),
    history: { replaceState() {} },
    navigator: {},
    confirm: () => true,
    prompt: () => null,
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout() {},
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    clearInterval() {},
    fetch: (url, opts = {}) => onFetch(url, opts),
  };

  vm.runInNewContext(scriptCode, sandbox, { filename: "killnaegi-board.inline.js" });

  function clickAct(act, dataset = {}) {
    const btn = {
      dataset,
      getAttribute: (k) => (k === "data-act" ? act : null),
      closest: (sel) => (sel === "[data-act]" ? btn : null),
      parentNode: { querySelector: () => null },
    };
    (docListeners.click || []).forEach((fn) => fn({ target: btn }));
  }

  return { document, getEl, clickAct, intervals };
}

function makeBaseBoard(overrides = {}) {
  const now = Date.now();
  return Object.assign({
    eventId: 12,
    admin: true,
    serverNow: now,
    updatedAt: new Date(now).toISOString(),
    past: false,
    auto: true,
    running: false,
    lateRevive: "penalty",
    revivePhase: 4,
    lateReviveCutSec: null,
    reviveGraceSec: null,
    boostMode: "seq",
    boostSeqs: [5, 7],
    boostMul: 1.5,
    event: {
      id: 12,
      name: "GmI 킬내기 12회",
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
        goal: 100,
        games: 2,
        kills: 15,
        chickens: 1,
        bonus: 0,
        excludedCount: 1,
        fallback3Man: true,
        members: [
          { slot: 1, ign: "P1" },
          { slot: 2, ign: "P2" },
          { slot: 3, ign: "P3" },
          { slot: 4, ign: "P4" },
        ],
        rows: [
          {
            seq: 1,
            matchId: "m-1",
            map: "에란겔",
            startedAt: now - 20 * 60000,
            place: 2,
            kills: 8,
            damage: 1200,
            dmgPts: 12,
            score: 10,
            reviveOut: true,
            revive: {
              state: "late",
              phase: 4,
              sec: 961,
              cutSec: 0,
              who: [{ slot: 2, ign: "P2", sec: 991 }],
            },
          },
        ],
      },
    ],
    hostLog: [
      {
        at: now - 10 * 60000,
        by: "진행자A",
        action: "lateRevive",
        before: { mode: "penalty", lateReviveCutSec: null },
        after: { mode: "penalty", lateReviveCutSec: 0 },
      },
      {
        at: now - 5 * 60000,
        by: "진행자A",
        action: "eventCreate",
        after: {
          name: "GmI 킬내기 12회",
          start: now - 30 * 60000,
          end: now + 90 * 60000,
          scoring: "race",
          lateRevive: "penalty",
          lateReviveCutSec: 0,
        },
      },
    ],
  }, overrides);
}

test("inline <script> blocks in killnaegi-board.html and killnaegi-app.html pass new Function and node --check", () => {
  for (const [name, html] of [["killnaegi-board.html", BOARD_HTML], ["killnaegi-app.html", APP_HTML]]) {
    const scripts = extractInlineScripts(html);
    assert.ok(scripts.length >= 1, `${name} should contain at least one inline script`);
    scripts.forEach((code, idx) => {
      assert.doesNotThrow(() => new Function(code), `${name} script[${idx}] should parse cleanly`);
      const tmp = path.join(os.tmpdir(), `gmi-check-${name}-${idx}-${process.pid}.js`);
      try {
        fs.writeFileSync(tmp, code, "utf8");
        execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
      } finally {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      }
    });
  }
});

test("killnaegi-board.html has zero outgoing snake_case late_revive_cut_sec POST body keys", () => {
  const script = extractInlineScripts(BOARD_HTML)[0];
  assert.equal(/\.\s*late_revive_cut_sec\s*=/.test(script), false, "must not assign .late_revive_cut_sec on outgoing request body");
  assert.equal(/\[\s*["']late_revive_cut_sec["']\s*\]\s*=/.test(script), false, "must not bracket-assign late_revive_cut_sec");
  assert.equal(/(?:\{|,)\s*["']?late_revive_cut_sec["']?\s*:/.test(script), false, "must not use late_revive_cut_sec object literal key");
  assert.match(script, /rvBody\.lateReviveCutSec\s*=/);
  assert.match(script, /createBody\.lateReviveCutSec\s*=/);
  assert.match(script, /bad_late_revive_cut\s*:/);
});

test("admin POST reviveSave sends camelCase lateReviveCutSec (990 -> 0 -> null) and UI renders 0초 properly", async () => {
  const posts = [];
  let stateCut = null;

  const harness = createBoardHarness({
    search: "?host=1",
    session: { kn_host: "test-key" },
    local: { kn_host_by: "진행자A" },
    onFetch: async (url, opts) => {
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ currentId: 12, officialSinceEventId: 10, events: [] }) };
      }
      if (url.includes("/api/killrace/board/admin")) {
        const body = JSON.parse(opts.body);
        posts.push(body);
        assert.equal(Object.prototype.hasOwnProperty.call(body, "late_revive_cut_sec"), false, "POST body must not include snake_case late_revive_cut_sec");
        if (Object.prototype.hasOwnProperty.call(body, "lateReviveCutSec")) {
          stateCut = body.lateReviveCutSec;
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, changed: true, rerun: "ok" }) };
      }
      if (url.includes("/api/killrace/board")) {
        return { ok: true, status: 200, json: async () => makeBaseBoard({ lateReviveCutSec: stateCut }) };
      }
      throw new Error("unexpected fetch: " + url);
    },
  });

  await flushMicrotasks();

  // Initial state: lateReviveCutSec === null -> default 4P+45초, empty input
  assert.match(harness.getEl("chips").innerHTML, /부활컷 <b>4P\+45초<\/b>/);
  assert.equal(harness.getEl("reviveCutSec").value, "");

  // 1) Save 990s
  harness.getEl("reviveMode").value = "penalty";
  harness.getEl("reviveCutSec").value = "990";
  harness.clickAct("reviveSave");
  await flushMicrotasks();

  assert.equal(posts.length, 1);
  assert.equal(posts[0].action, "lateRevive");
  assert.equal(posts[0].lateReviveCutSec, 990);
  assert.equal(Object.prototype.hasOwnProperty.call(posts[0], "late_revive_cut_sec"), false);
  assert.match(harness.getEl("chips").innerHTML, /부활컷 <b>16:30<\/b> \(990초\)/);
  assert.equal(harness.getEl("reviveCutSec").value, "990");

  // 2) Save 0s -> MUST display 0:00 (0초), NOT default/empty!
  harness.getEl("reviveCutSec").value = "0";
  harness.clickAct("reviveSave");
  await flushMicrotasks();

  assert.equal(posts.length, 2);
  assert.equal(posts[1].lateReviveCutSec, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(posts[1], "late_revive_cut_sec"), false);
  assert.match(harness.getEl("chips").innerHTML, /부활컷 <b>0:00<\/b> \(0초\)/);
  assert.equal(harness.getEl("reviveCutSec").value, "0");
  assert.match(harness.getEl("reviveNote").textContent, /0:00 \(0초/);

  // 3) Clear from 0s back to "" -> MUST send lateReviveCutSec: null
  harness.getEl("reviveCutSec").value = "";
  harness.clickAct("reviveSave");
  await flushMicrotasks();

  assert.equal(posts.length, 3);
  assert.equal(posts[2].lateReviveCutSec, null);
  assert.equal(Object.prototype.hasOwnProperty.call(posts[2], "late_revive_cut_sec"), false);
  assert.match(harness.getEl("chips").innerHTML, /부활컷 <b>4P\+45초<\/b>/);
  assert.equal(harness.getEl("reviveCutSec").value, "");
});

test("admin POST evCreate sends camelCase lateReviveCutSec (including 0) and never late_revive_cut_sec", async () => {
  const posts = [];
  const harness = createBoardHarness({
    search: "?host=1",
    session: { kn_host: "test-key" },
    local: { kn_host_by: "진행자A" },
    onFetch: async (url, opts) => {
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ currentId: 12, officialSinceEventId: 10, events: [] }) };
      }
      if (url.includes("/api/killrace/board/admin")) {
        const body = JSON.parse(opts.body);
        posts.push(body);
        return { ok: true, status: 200, json: async () => ({ ok: true, event: { name: body.name } }) };
      }
      return { ok: true, status: 200, json: async () => makeBaseBoard() };
    },
  });

  await flushMicrotasks();

  // Create event with cut = 0
  harness.getEl("newName").value = "GmI 킬내기 13회";
  harness.getEl("newStart").value = "2026-12-12T20:00";
  harness.getEl("newEnd").value = "2026-12-12T23:00";
  harness.getEl("newScoring").value = "race";
  harness.getEl("newLateRevive").value = "penalty";
  harness.getEl("newReviveCutSec").value = "0";
  harness.clickAct("evCreate");
  await flushMicrotasks();

  assert.equal(posts.length, 1);
  assert.equal(posts[0].action, "eventCreate");
  assert.equal(posts[0].lateReviveCutSec, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(posts[0], "late_revive_cut_sec"), false);

  // Create event with empty cut -> omit lateReviveCutSec
  harness.getEl("newName").value = "GmI 킬내기 14회";
  harness.getEl("newStart").value = "2026-12-13T20:00";
  harness.getEl("newEnd").value = "2026-12-13T23:00";
  harness.getEl("newReviveCutSec").value = "";
  harness.clickAct("evCreate");
  await flushMicrotasks();

  assert.equal(posts.length, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(posts[1], "lateReviveCutSec"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(posts[1], "late_revive_cut_sec"), false);
});

test("bad_late_revive_cut server error code maps to Korean message and client rejects out-of-range cuts", async () => {
  let postCount = 0;
  const harness = createBoardHarness({
    search: "?host=1",
    session: { kn_host: "test-key" },
    local: { kn_host_by: "진행자A" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ currentId: 12, officialSinceEventId: 10, events: [] }) };
      }
      if (url.includes("/api/killrace/board/admin")) {
        postCount++;
        return { ok: false, status: 400, json: async () => ({ error: { code: "bad_late_revive_cut" } }) };
      }
      return { ok: true, status: 200, json: async () => makeBaseBoard() };
    },
  });

  await flushMicrotasks();

  // Client-side invalid cut (-1, 3601, decimal) should block before fetch
  harness.getEl("reviveMode").value = "penalty";
  for (const bad of ["-1", "3601", "12.5"]) {
    harness.getEl("reviveCutSec").value = bad;
    harness.clickAct("reviveSave");
    await flushMicrotasks();
    assert.equal(postCount, 0, `bad cut ${bad} must be rejected client-side`);
    assert.match(harness.getEl("reviveMsg").textContent, /0~3600/);
  }

  // Server returning bad_late_revive_cut must render mapped EV_ERR Korean message
  harness.getEl("reviveCutSec").value = "100";
  harness.clickAct("reviveSave");
  await flushMicrotasks();

  assert.equal(postCount, 1);
  assert.equal(harness.getEl("reviveMsg").textContent, "늦은 부활 컷은 0~3600 사이 정수로 적어 주세요");
});

test("0초 UI rendering in game rows, hostLog, legacy snake_case fallback, and killnaegi-app.html reviveCutNote", async () => {
  const harness = createBoardHarness({
    search: "?host=1",
    session: { kn_host: "test-key" },
    local: { kn_host_by: "진행자A" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ currentId: 12, officialSinceEventId: 10, events: [] }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => makeBaseBoard({ lateReviveCutSec: undefined, late_revive_cut_sec: 0 }),
      };
    },
  });

  await flushMicrotasks();

  // Legacy snake_case read fallback with 0s
  assert.match(harness.getEl("chips").innerHTML, /부활컷 <b>0:00<\/b> \(0초\)/);

  // hostLog renders 0s cut cleanly
  assert.match(harness.getEl("hostLog").innerHTML, /컷 0:00/);

  // Open team detail -> game row reviveWho shows (컷 0:00)
  harness.clickAct("toggle", { team: "알파팀" });
  assert.match(harness.getEl("standings").innerHTML, /\(컷 0:00\)/);

  // killnaegi-app.html reviveCutNote handles 0s and null properly
  const appScript = extractInlineScripts(APP_HTML).join("\n");
  const fnMatch = appScript.match(/function reviveCutNote\(board\)\s*\{[\s\S]*?\r?\n  \}/);
  assert.ok(fnMatch, "killnaegi-app.html must define reviveCutNote(board)");
  const reviveCutNote = new Function(fnMatch[0] + "\nreturn reviveCutNote;")();
  assert.match(reviveCutNote({ revivePhase: 4, lateReviveCutSec: 0 }), /0:00 · 0초/);
  assert.match(reviveCutNote({ revivePhase: 4, late_revive_cut_sec: 0 }), /0:00 · 0초/);
  assert.match(reviveCutNote({ revivePhase: 4, lateReviveCutSec: null }), /기본 컷 4페이즈 시작 \+ 45초/);
});

test("?obs=1 overlay mode remains 100% intact (no reviveCutChip, no host/season/csv/ex-pub/cor3 DOM)", async () => {
  for (const past of [false, true]) {
    const harness = createBoardHarness({
      search: "?obs=1&host=1",
      session: { kn_host: "test-key" },
      onFetch: async (url) => {
        if (url.includes("/api/killrace/events")) {
          return { ok: true, status: 200, json: async () => ({ currentId: 12, officialSinceEventId: 10, events: [] }) };
        }
        return {
          ok: true,
          status: 200,
          json: async () => makeBaseBoard({ admin: false, past, lateReviveCutSec: 0 }),
        };
      },
    });

    await flushMicrotasks();

    assert.equal(harness.document.documentElement.classList.contains("obs"), true);
    assert.equal(harness.document.body.classList.contains("obs"), true);
    assert.equal(harness.getEl("hostGate").hidden, true);
    assert.equal(harness.getEl("hostCard").hidden, true);
    assert.equal(harness.getEl("evCard").hidden, true);

    const chipsHtml = harness.getEl("chips").innerHTML;
    assert.equal(chipsHtml.includes("부활컷"), false, `obs mode (past=${past}) must NOT render reviveCutChip`);
    assert.equal(chipsHtml.includes("공식 시즌"), false, `obs mode (past=${past}) must NOT render seasonChip`);
    assert.equal(chipsHtml.includes("CSV"), false, `obs mode (past=${past}) must NOT render csvChip`);
    assert.equal(chipsHtml.includes("진행자"), false, `obs mode (past=${past}) must NOT render host chip`);
    if (!past) {
      assert.match(chipsHtml, /남은 <b>\d+분<\/b>/, "obs live mode must keep countdown timer chip");
    }

    const standingsHtml = harness.getEl("standings").innerHTML;
    assert.match(standingsHtml, /class="obs-goal"/, "obs mode must preserve .obs-goal");
    assert.match(standingsHtml, /class="obs-bar"/, "obs mode must preserve .obs-bar");
    assert.equal(standingsHtml.includes("ex-pub"), false, "obs mode must NOT render .ex-pub");
    assert.equal(standingsHtml.includes("cor3"), false, "obs mode must NOT render .cor3");
  }
});
