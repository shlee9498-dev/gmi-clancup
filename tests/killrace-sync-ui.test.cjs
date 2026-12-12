"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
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
    style: {},
    dataset: {},
    classList: makeClassList(),
    focus() {},
    scrollIntoView() {},
    remove() {},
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

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function createHubHarness({ local = {}, onFetch }) {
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
  getEl("heroDiscordLink").hidden = true;

  const docListeners = {};
  const intervals = [];
  const document = {
    title: "",
    hidden: false,
    visibilityState: "visible",
    getElementById: getEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };

  const location = {
    hostname: "localhost",
    origin: "http://localhost:4311",
    pathname: "/killrace/",
    search: "",
    hash: "",
    href: "http://localhost:4311/killrace/",
    replace(u) { location.href = u; },
    reload() {},
  };

  const sandbox = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    Uint8Array, encodeURIComponent, URL, URLSearchParams,
    location,
    document,
    localStorage: makeStorage(local),
    sessionStorage: makeStorage(),
    history: { replaceState() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval(fn, ms) { intervals.push({ fn, ms, cleared: false }); return intervals.length; },
    clearInterval(id) { if (intervals[id - 1]) intervals[id - 1].cleared = true; },
    addEventListener() {},
    crypto: { getRandomValues(arr) { for (let i = 0; i < arr.length; i++) arr[i] = i + 1; return arr; } },
    fetch: (url, opts = {}) => onFetch(url, opts),
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);

  vm.runInContext(HUB_JS, ctx, { filename: "killrace/app.js" });
  vm.runInContext(extractInlineScripts(HUB_HTML)[0], ctx, { filename: "killrace/index.inline.js" });

  return {
    getEl,
    document,
    intervals,
    fireVisibility(hidden) {
      document.hidden = hidden;
      document.visibilityState = hidden ? "hidden" : "visible";
      (docListeners.visibilitychange || []).forEach((fn) => fn());
    },
  };
}

function createAppHarness({ local = {}, onFetch }) {
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(APP_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };

  const docListeners = {};
  const intervals = [];
  const document = {
    title: "",
    readyState: "complete",
    hidden: false,
    visibilityState: "visible",
    documentElement: { classList: makeClassList() },
    body: { classList: makeClassList() },
    getElementById: getEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
    removeEventListener() {},
  };

  const location = {
    hostname: "localhost",
    origin: "http://localhost:4311",
    pathname: "/killnaegi-app.html",
    search: "",
    hash: "#home",
    href: "http://localhost:4311/killnaegi-app.html#home",
  };

  const sandbox = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    Uint8Array, encodeURIComponent, URL, URLSearchParams,
    location,
    document,
    localStorage: makeStorage(local),
    sessionStorage: makeStorage(),
    history: { replaceState() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval(fn, ms) { intervals.push({ fn, ms, cleared: false }); return intervals.length; },
    clearInterval(id) { if (intervals[id - 1]) intervals[id - 1].cleared = true; },
    addEventListener() {},
    scrollTo() {},
    confirm: () => true,
    Image: function () {},
    crypto: { getRandomValues(arr) { for (let i = 0; i < arr.length; i++) arr[i] = i + 1; return arr; } },
    fetch: (url, opts = {}) => onFetch(url, opts),
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  const appScripts = extractInlineScripts(APP_HTML);
  vm.runInContext(appScripts[appScripts.length - 1], ctx, { filename: "killnaegi-app.inline.js" });

  return {
    getEl,
    document,
    intervals,
    fireVisibility(hidden) {
      document.hidden = hidden;
      document.visibilityState = hidden ? "hidden" : "visible";
      (docListeners.visibilitychange || []).forEach((fn) => fn());
    },
  };
}

function createApplyHarness({ local = {}, onFetch }) {
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(APPLY_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  getEl("apply").hidden = true;
  getEl("mine").hidden = true;
  getEl("autoThreadWrap").hidden = true;

  const docListeners = {};
  const intervals = [];
  const document = {
    title: "",
    hidden: false,
    visibilityState: "visible",
    getElementById: getEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };

  const location = {
    hostname: "localhost",
    origin: "http://localhost:4311",
    pathname: "/killnaegi.html",
    search: "",
    hash: "",
    href: "http://localhost:4311/killnaegi.html",
  };
  const windowObj = { location, document, confirm: () => true };

  const sandbox = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    Uint8Array, encodeURIComponent, URL, URLSearchParams,
    window: windowObj,
    location,
    document,
    localStorage: makeStorage(local),
    sessionStorage: makeStorage(),
    history: { replaceState() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval(fn, ms) { intervals.push({ fn, ms, cleared: false }); return intervals.length; },
    clearInterval(id) { if (intervals[id - 1]) intervals[id - 1].cleared = true; },
    fetch: (url, opts = {}) => onFetch(url, opts),
  };

  vm.runInNewContext(extractInlineScripts(APPLY_HTML)[0], sandbox, { filename: "killnaegi.inline.js" });

  return {
    getEl,
    document,
    intervals,
    fireVisibility(hidden) {
      document.hidden = hidden;
      document.visibilityState = hidden ? "hidden" : "visible";
      (docListeners.visibilitychange || []).forEach((fn) => fn());
    },
  };
}

const SAMPLE_ENTRIES = [
  // 1) discordName !== pubgName + direct p.tier
  { discordId: "123456789012345678", discordName: "무리", pubgName: "GmI_Muri", tier: 3, role: "confirmed", source: "discord" },
  // 2) discordName === pubgName (case-insensitive) + direct p.tier -> no duplicate
  { discordId: "223456789012345678", discordName: "alpha1", pubgName: "Alpha1", tier: 2, role: "confirmed", source: "app" },
  // 3) p.tier missing -> fallback to page TIERS map
  { discordId: "323456789012345678", discordName: "현태", pubgName: "GmI_Hyun", tier: null, role: "sixman_wait", source: "discord" },
  // 4) p.tier missing AND not in TIERS map -> cleanly omitted, no NaN/undefined; raw snowflake in discordName stripped
  { discordId: "423456789012345678", discordName: "423456789012345678", pubgName: "NewPlayer99", role: "confirmed", source: "app" },
];

const SAMPLE_TIERS = [
  { ign: "Alpha1", tier: 5, rank: 20 }, // p.tier (2) MUST take precedence over TIERS map (5)
  { ign: "GmI_Hyun", tier: 1.5, rank: 2 },
];

const VALID_THREAD_URL = "https://discord.com/channels/900000000000000001/900000000000000002";

function assertNoDiscordIds(html) {
  for (const id of ["123456789012345678", "223456789012345678", "323456789012345678", "423456789012345678"]) {
    assert.equal(html.includes(id), false, `rendered HTML must never leak discordId ${id}`);
  }
  assert.equal(html.includes("undefined"), false, "rendered HTML must not contain undefined");
  assert.equal(html.includes("NaN"), false, "rendered HTML must not contain NaN");
}

test("all 3 modified pages pass node --check syntax verification", () => {
  for (const [name, html] of [
    ["killrace/index.html", HUB_HTML],
    ["killnaegi-app.html", APP_HTML],
    ["killnaegi.html", APPLY_HTML],
  ]) {
    const scripts = extractInlineScripts(html);
    assert.ok(scripts.length >= 1, `${name} must have inline script`);
    scripts.forEach((code, idx) => {
      const tmp = path.join(os.tmpdir(), `gmi-sync-check-${idx}-${process.pid}.js`);
      try {
        fs.writeFileSync(tmp, code, "utf8");
        execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
      } finally {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      }
    });
  }
});

test("killrace/index.html displays discord+steam+tier (deduped, p.tier priority + TIERS fallback, 0 discordId) and safe discordThreadUrl", async () => {
  const now = Date.now();
  const h = createHubHarness({
    onFetch: async (url) => {
      if (url.includes("/api/killrace/auto/session")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            serverNow: now,
            session: {
              id: "auto-sync-1",
              title: "저녁 자율 킬내기",
              status: "open",
              startAt: now + 30 * 60000,
              endAt: now + 150 * 60000,
              discordThreadUrl: VALID_THREAD_URL,
              counts: { confirmed: 3, checkedIn: 0, waiting: 1 },
              entries: SAMPLE_ENTRIES,
            },
          }),
        };
      }
      if (url.includes("/api/killrace/tiers")) {
        return { ok: true, status: 200, json: async () => ({ list: SAMPLE_TIERS }) };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();
  const chipsHtml = h.getEl("heroChips").innerHTML;
  assert.match(chipsHtml, /무리 \(GmI_Muri\) · <span class="pt">3T<\/span>/);
  assert.match(chipsHtml, /Alpha1 · <span class="pt">2T<\/span>/);
  assert.equal(chipsHtml.includes("alpha1 (Alpha1)"), false, "identical discord/steam nicks must not duplicate");
  assert.match(chipsHtml, /현태 \(GmI_Hyun\) · <span class="pt">1\.5T<\/span> \(대타\)/);
  assert.match(chipsHtml, />NewPlayer99<\/span>/);
  assertNoDiscordIds(chipsHtml);

  // Valid Discord thread link
  assert.equal(h.getEl("heroDiscordLink").hidden, false);
  assert.equal(h.getEl("heroDiscordLink").href, VALID_THREAD_URL);
  assert.match(HUB_HTML, /id="heroDiscordLink"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
});

test("killnaegi-app.html displays discord+steam+tier (deduped, p.tier priority + TIERS fallback, 0 discordId) and safe discordThreadUrl", async () => {
  const now = Date.now();
  const h = createAppHarness({
    onFetch: async (url) => {
      if (url.includes("/api/killrace/auto/session")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            serverNow: now,
            session: {
              id: "auto-sync-2",
              title: "저녁 자율 킬내기",
              status: "open",
              startAt: now + 30 * 60000,
              endAt: now + 150 * 60000,
              discordThreadUrl: VALID_THREAD_URL,
              counts: { confirmed: 3, checkedIn: 0, waiting: 1 },
              entries: SAMPLE_ENTRIES,
            },
          }),
        };
      }
      if (url.includes("/api/killrace/tiers")) {
        return { ok: true, status: 200, json: async () => ({ list: SAMPLE_TIERS }) };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();
  const bodyHtml = h.getEl("autoBody").innerHTML;
  assert.match(bodyHtml, /무리 \(GmI_Muri\) · <span class="ptier">3T<\/span>/);
  assert.match(bodyHtml, /Alpha1 · <span class="ptier">2T<\/span>/);
  assert.equal(bodyHtml.includes("alpha1 (Alpha1)"), false);
  assert.match(bodyHtml, /현태 \(GmI_Hyun\) · <span class="ptier">1\.5T<\/span> \(대타\)/);
  assert.match(bodyHtml, /NewPlayer99<span class="psrc app">앱<\/span>/);
  assertNoDiscordIds(bodyHtml);

  assert.match(bodyHtml, new RegExp(`href="${VALID_THREAD_URL.replace(/\//g, "\\/")}"[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*>💬 디코 모집글 보기`));
});

test("killnaegi.html displays discord+steam+tier (deduped, p.tier priority + TIERS fallback, 0 discordId) and safe discordThreadUrl", async () => {
  const now = Date.now();
  const h = createApplyHarness({
    onFetch: async (url) => {
      if (url.includes("/api/killrace/auto/session")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            session: {
              id: "auto-sync-3",
              title: "저녁 자율 킬내기",
              status: "open",
              startAt: now + 30 * 60000,
              endAt: now + 150 * 60000,
              discordThreadUrl: VALID_THREAD_URL,
              counts: { confirmed: 3, checkedIn: 0, waiting: 1 },
              entries: SAMPLE_ENTRIES,
            },
          }),
        };
      }
      if (url.includes("/api/killrace/tiers")) {
        return { ok: true, status: 200, json: async () => ({ list: SAMPLE_TIERS }) };
      }
      if (url.includes("/api/killrace/apply")) {
        return { ok: true, status: 200, json: async () => ({ label: "8회", closed: true, count: 0, cap: 20, list: [] }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();
  const peopleHtml = h.getEl("people").innerHTML;
  assert.match(peopleHtml, /<b>무리 \(GmI_Muri\)<\/b> · 3T/);
  assert.match(peopleHtml, /<b>Alpha1<\/b> · 2T/);
  assert.equal(peopleHtml.includes("alpha1 (Alpha1)"), false);
  assert.match(peopleHtml, /<b>현태 \(GmI_Hyun\)<\/b> · 1\.5T · 대타/);
  assert.match(peopleHtml, /<b>NewPlayer99<\/b><\/span>/);
  assertNoDiscordIds(peopleHtml);

  assert.equal(h.getEl("autoThreadWrap").hidden, false);
  assert.equal(h.getEl("autoThreadLink").href, VALID_THREAD_URL);
  assert.match(APPLY_HTML, /id="autoThreadLink"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
});

test("malicious or non-whitelisted discordThreadUrl values are blocked across all 3 pages", async () => {
  const now = Date.now();
  const badUrls = [
    "javascript:alert(1)",
    "https://evil.example/channels/900000000000000001/900000000000000002",
    "https://discord.com/channels/abc/def",
    "https://discord.com/channels/900000000000000001/900000000000000002/extra",
  ];

  for (const badUrl of badUrls) {
    const mkFetch = (url) => {
      if (url.includes("/api/killrace/auto/session")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            serverNow: now,
            session: {
              id: "auto-bad",
              status: "open",
              discordThreadUrl: badUrl,
              counts: { confirmed: 1, checkedIn: 0, waiting: 0 },
              entries: [{ discordName: "테스터", pubgName: "Tester1", tier: 4, role: "confirmed" }],
            },
          }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}), text: async () => "{}" });
    };

    const hub = createHubHarness({ onFetch: mkFetch });
    const app = createAppHarness({ onFetch: mkFetch });
    const apply = createApplyHarness({ onFetch: mkFetch });
    await flushMicrotasks();

    assert.equal(hub.getEl("heroDiscordLink").hidden, true, `hub must hide link for ${badUrl}`);
    assert.equal(app.getEl("autoBody").innerHTML.includes("디코 모집글 보기"), false, `app must omit link for ${badUrl}`);
    assert.equal(apply.getEl("autoThreadWrap").hidden, true, `apply must hide link for ${badUrl}`);
  }
});

test("15s polling, visibilitychange refresh, in-flight guard, and status gating work across all 3 pages", async () => {
  const now = Date.now();

  for (const [label, createFn, getRenderedHtml] of [
    ["killrace/index.html", createHubHarness, (h) => h.getEl("heroChips").innerHTML],
    ["killnaegi-app.html", createAppHarness, (h) => h.getEl("autoBody").innerHTML],
    ["killnaegi.html", createApplyHarness, (h) => h.getEl("people").innerHTML],
  ]) {
    let sessionCalls = 0;
    let currentStatus = "open";
    let currentEntries = [{ discordName: "유저A", pubgName: "UserA", tier: 4, role: "confirmed" }];
    let pendingResolve = null;

    const h = createFn({
      onFetch: (url) => {
        if (url.includes("/api/killrace/auto/session")) {
          sessionCalls += 1;
          if (pendingResolve === "hold") {
            return new Promise((resolve) => {
              pendingResolve = () => resolve({
                ok: true,
                status: 200,
                json: async () => ({
                  serverNow: now,
                  session: {
                    id: "poll-1",
                    status: currentStatus,
                    counts: { confirmed: currentEntries.length, checkedIn: 0, waiting: 0 },
                    entries: currentEntries,
                  },
                }),
              });
            });
          }
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              serverNow: now,
              session: {
                id: "poll-1",
                status: currentStatus,
                counts: { confirmed: currentEntries.length, checkedIn: 0, waiting: 0 },
                entries: currentEntries,
              },
            }),
          });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({}), text: async () => "{}" });
      },
    });

    await flushMicrotasks();
    assert.equal(sessionCalls, 1, `${label}: initial load calls /auto/session once`);
    assert.match(getRenderedHtml(h), /유저A \(UserA\)/);

    const poll15 = h.intervals.find((it) => it.ms === 15000 && !it.cleared);
    assert.ok(poll15, `${label}: must register a 15000ms polling interval`);

    // 1) Hidden tab skips polling
    h.document.hidden = true;
    h.document.visibilityState = "hidden";
    poll15.fn();
    await flushMicrotasks();
    assert.equal(sessionCalls, 1, `${label}: hidden tab must skip 15s poll`);

    // 2) Tab becomes visible -> visibilitychange triggers immediate refresh with Discord-side changes
    currentEntries = [
      { discordName: "유저A", pubgName: "UserA", tier: 4, role: "confirmed" },
      { discordName: "디코신규", pubgName: "DiscordNew", tier: 2, role: "sixman_wait" },
    ];
    h.fireVisibility(false);
    await flushMicrotasks();
    assert.equal(sessionCalls, 2, `${label}: visibilitychange to visible must refresh`);
    assert.match(getRenderedHtml(h), /디코신규 \(DiscordNew\)/);

    // 3) In-flight guard prevents overlapping duplicate requests
    pendingResolve = "hold";
    poll15.fn();
    poll15.fn();
    h.fireVisibility(false);
    assert.equal(sessionCalls, 3, `${label}: in-flight guard must block duplicate concurrent fetches`);
    pendingResolve();
    pendingResolve = null;
    await flushMicrotasks();

    // 4) Cancel to 0 entries via Discord clears roster on next poll
    currentEntries = [];
    poll15.fn();
    await flushMicrotasks();
    assert.equal(sessionCalls, 4, `${label}: active open poll refreshes`);
    assert.equal(getRenderedHtml(h).includes("유저A"), false, `${label}: cancelled user must disappear on sync`);

    // 5) Status "finished" stops 15s recruitment polling
    currentStatus = "finished";
    poll15.fn();
    await flushMicrotasks();
    const afterFinished = sessionCalls;
    poll15.fn();
    h.fireVisibility(false);
    await flushMicrotasks();
    assert.equal(sessionCalls, afterFinished, `${label}: finished session must not poll`);
  }
});
