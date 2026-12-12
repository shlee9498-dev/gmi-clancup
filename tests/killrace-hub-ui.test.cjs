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
const HUB_CSS = fs.readFileSync(path.join(ROOT, "killrace", "app.css"), "utf8");
const HUB_JS = fs.readFileSync(path.join(ROOT, "killrace", "app.js"), "utf8");
const PRIZE_HTML = fs.readFileSync(path.join(ROOT, "killrace", "prize.html"), "utf8");
const GIFTS_HTML = fs.readFileSync(path.join(ROOT, "killrace", "gifts.html"), "utf8");
const COIN_HTML = fs.readFileSync(path.join(ROOT, "killrace", "coin.html"), "utf8");
const APP_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-app.html"), "utf8");
const APPLY_HTML = fs.readFileSync(path.join(ROOT, "killnaegi.html"), "utf8");
const BOARD_HTML = fs.readFileSync(path.join(ROOT, "killnaegi-board.html"), "utf8");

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
  return new Promise((resolve) => setImmediate(() => setImmediate(() => setImmediate(resolve))));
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

function createHubHarness({ hash = "", search = "", local = {}, session = {}, onFetch }) {
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(HUB_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };

  // Honor initial hidden attribute on tab panels
  getEl("panel-home").hidden = false;
  getEl("panel-tiers").hidden = true;
  getEl("panel-account").hidden = true;

  const docListeners = {};
  const winListeners = {};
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
  const sessionMap = new Map(Object.entries(session));
  const makeStorage = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  });

  const redirects = [];
  const location = {
    hostname: "localhost",
    origin: "http://localhost:4311",
    pathname: "/killrace/",
    search,
    hash,
    href: "http://localhost:4311/killrace/" + search + hash,
    replace(u) { redirects.push(u); location.href = u; },
    reload() {},
  };

  const windowObj = {
    location,
    document,
    addEventListener(type, fn) {
      if (!winListeners[type]) winListeners[type] = [];
      winListeners[type].push(fn);
    },
    crypto: { getRandomValues(arr) { for (let i = 0; i < arr.length; i++) arr[i] = i + 1; return arr; } },
  };

  const sandbox = {
    console, Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Promise, Error, isFinite,
    Uint8Array, encodeURIComponent, URL, URLSearchParams,
    location,
    document,
    localStorage: makeStorage(localMap),
    sessionStorage: makeStorage(sessionMap),
    history: { replaceState(_, __, url) { if (String(url).startsWith("#")) location.hash = url; } },
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    addEventListener: windowObj.addEventListener,
    crypto: windowObj.crypto,
    fetch: (url, opts = {}) => onFetch(url, opts),
  };
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);

  vm.runInContext(HUB_JS, ctx, { filename: "killrace/app.js" });
  const inlineScript = extractInlineScripts(HUB_HTML)[0];
  vm.runInContext(inlineScript, ctx, { filename: "killrace/index.inline.js" });

  function clickSelector(attrName, attrVal, extra = {}) {
    const target = {
      getAttribute: (k) => (k === attrName ? attrVal : (extra[k] ?? null)),
      closest: (sel) => (sel === `[${attrName}]` ? target : null),
    };
    (docListeners.click || []).forEach((fn) => fn({ target, preventDefault() {} }));
  }

  return { getEl, redirects, clickSelector };
}

function createKillnaegiApplyHarness({ local = {}, session = {}, onFetch }) {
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
  const sessionMap = new Map(Object.entries(session));
  const makeStorage = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  });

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
    localStorage: makeStorage(localMap),
    sessionStorage: makeStorage(sessionMap),
    history: { replaceState() {} },
    setTimeout: () => 0,
    clearTimeout() {},
    fetch: (url, opts = {}) => onFetch(url, opts),
  };

  const script = extractInlineScripts(APPLY_HTML)[0];
  vm.runInNewContext(script, sandbox, { filename: "killnaegi.inline.js" });

  function clickAuto(act, role) {
    const target = {
      getAttribute: (k) => (k === "data-auto" ? act : k === "data-role" ? (role || null) : null),
      closest: (sel) => (sel === "[data-auto]" ? target : null),
    };
    (docListeners.click || []).forEach((fn) => fn({ target, preventDefault() {} }));
  }

  return { getEl, clickAuto };
}

test("all JS files and inline <script> blocks across killrace/*, killnaegi-app.html, killnaegi.html, and killnaegi-board.html pass node --check", () => {
  execFileSync(process.execPath, ["--check", path.join(ROOT, "killrace", "app.js")], { stdio: "pipe" });
  for (const [name, html] of [
    ["killrace/index.html", HUB_HTML],
    ["killrace/prize.html", PRIZE_HTML],
    ["killrace/gifts.html", GIFTS_HTML],
    ["killrace/coin.html", COIN_HTML],
    ["killnaegi-app.html", APP_HTML],
    ["killnaegi.html", APPLY_HTML],
    ["killnaegi-board.html", BOARD_HTML],
  ]) {
    const scripts = extractInlineScripts(html);
    assert.ok(scripts.length >= 1, `${name} should contain at least one inline script`);
    scripts.forEach((code, idx) => {
      assert.doesNotThrow(() => new Function(code), `${name} script[${idx}] should parse`);
      const tmp = path.join(os.tmpdir(), `gmi-hub-check-${idx}-${process.pid}.js`);
      try {
        fs.writeFileSync(tmp, code, "utf8");
        execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
      } finally {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      }
    });
  }
});

test("killrace/index.html defaults to home tab (🏠 킬내기 홈), has exact 6-tab order with ⚙️ 내 계정 last, and supports deep-link tabs", async () => {
  const navMatch = HUB_HTML.match(/<nav class="tabs six"[\s\S]*?<\/nav>/);
  assert.ok(navMatch, "killrace/index.html must contain .tabs.six navigation");
  const labels = Array.from(navMatch[0].matchAll(/<a [^>]*>([^<]+)<\/a>/g)).map((m) => m[1].trim());
  assert.deepEqual(labels, [
    "🏠 킬내기 홈",
    "🏆 티어·리더보드",
    "💰 내 상금",
    "🎁 기프티콘함",
    "🪙 코인",
    "⚙️ 내 계정",
  ]);

  // Sub-pages share identical 6-tab order
  for (const [name, html] of [["prize.html", PRIZE_HTML], ["gifts.html", GIFTS_HTML], ["coin.html", COIN_HTML]]) {
    const subNav = html.match(/<nav class="tabs six"[\s\S]*?<\/nav>/);
    assert.ok(subNav, `${name} must use .tabs.six`);
    const subLabels = Array.from(subNav[0].matchAll(/<a [^>]*>([^<]+)<\/a>/g)).map((m) => m[1].trim());
    assert.deepEqual(subLabels, labels, `${name} must match exact 6-tab order`);
  }

  // Default landing -> home visible, tiers & account hidden
  const hDefault = createHubHarness({
    onFetch: async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => "" }),
  });
  await flushMicrotasks();
  assert.equal(hDefault.getEl("panel-home").hidden, false);
  assert.equal(hDefault.getEl("panel-tiers").hidden, true);
  assert.equal(hDefault.getEl("panel-account").hidden, true);
  assert.equal(hDefault.getEl("tab-home").getAttribute("aria-selected"), "true");

  // Deep-link #account -> account visible
  const hAcct = createHubHarness({
    hash: "#account",
    onFetch: async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => "" }),
  });
  await flushMicrotasks();
  assert.equal(hAcct.getEl("panel-home").hidden, true);
  assert.equal(hAcct.getEl("panel-account").hidden, false);

  // Deep-link ?tab=prizes -> redirects to prize.html
  const hPrize = createHubHarness({
    search: "?tab=prizes",
    onFetch: async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => "" }),
  });
  assert.equal(hPrize.redirects[0], "prize.html");
});

test("killrace/index.html renders hero schedule, 1-click signup/cancel without retyping, my tier & allocation, clan tier filter/search, and leaderboard TOP 5", async () => {
  const now = Date.now();
  const posts = [];
  let signedUp = false;

  const h = createHubHarness({
    local: { kr_token: "valid-jwt" },
    onFetch: async (url, opts = {}) => {
      if (opts.method === "POST") {
        posts.push({ url, body: JSON.parse(opts.body) });
        if (url.includes("/api/killrace/auto/signup")) signedUp = true;
        if (url.includes("/api/killrace/auto/cancel")) signedUp = false;
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes("/api/killrace/me/standing")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            linked: true,
            ign: "Alpha1",
            tier: { tier: 2, rank: 3, quotaPts: 40, quotaKills: 18 },
            leaderboard: { rank: 2, label: "CHALLENGER" },
          }),
        };
      }
      if (url.includes("/api/killrace/me")) {
        return { ok: true, status: 200, json: async () => ({ member: { ign: "Alpha1", linked: true, kind: "clan" } }) };
      }
      if (url.includes("/api/killrace/auto/session")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            serverNow: now,
            session: {
              id: "sess-101",
              title: "저녁 자율 킬내기",
              status: "open",
              startAt: now + 20 * 60000,
              endAt: now + 140 * 60000,
              timeCutMode: "hard",
              counts: { confirmed: signedUp ? 7 : 6, checkedIn: 2, waiting: 0 },
              entries: [
                { pubgName: "Beta2", tier: 3, role: "confirmed" },
                ...(signedUp ? [{ pubgName: "Alpha1", tier: 2, role: "confirmed", isMe: true }] : []),
              ],
              me: signedUp ? { signedUp: true, role: "confirmed", checkedIn: false } : { signedUp: false },
            },
          }),
        };
      }
      if (url.includes("/api/killrace/board")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            eventId: 20,
            event: { id: 20, name: "GmI 킬내기 20회", start: now - 3600000, end: now - 60000 },
            teams: [
              { rank: 1, name: "1팀", kills: 22, chickens: 2, total: 96 },
              { rank: 2, name: "2팀", kills: 18, chickens: 1, total: 80 },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/tiers")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            list: [
              { ign: "Alpha1", tier: 2, rank: 3 },
              { ign: "Beta2", tier: 3, rank: 7 },
              { ign: "Gamma9", tier: 7, rank: 35 },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/career")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            players: [
              { ign: "Alpha1", games: 14, killsPerGame: 4.5, damagePerGame: 612 },
              { ign: "Beta2", games: 9, killsPerGame: 3.1, damagePerGame: 450 },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/leaderboard")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rules: { minGames: 10, season: { no: 45 } },
            list: [
              { rank: 1, ign: "AceOne", label: "UNTOUCHABLE", games: 18, kpg: "5.20", dpg: 720 },
              { rank: 2, ign: "Alpha1", label: "CHALLENGER", games: 14, kpg: "4.50", dpg: 612 },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();

  // Hero card: schedule, 2h hard cutoff, count, 1-click apply button, no unlinked banner
  assert.equal(h.getEl("unlinkedBanner").hidden, true);
  assert.match(h.getEl("heroStatus").textContent, /참가 모집 중/);
  assert.match(h.getEl("heroPills").innerHTML, /2시간 하드 컷오프/);
  assert.equal(h.getEl("heroCount").textContent, "6명 신청 중");
  assert.match(h.getEl("heroActs").innerHTML, /⚡ 1클릭 참가 신청/);

  // 1-click signup without retyping any form
  h.clickSelector("data-auto", "signup", { "data-role": "confirmed" });
  await flushMicrotasks();
  assert.equal(posts.length, 1);
  assert.match(posts[0].url, /\/api\/killrace\/auto\/signup$/);
  assert.equal(posts[0].body.sessionId, "sess-101");
  assert.equal(posts[0].body.role, "confirmed");
  assert.match(h.getEl("heroActs").innerHTML, /❌ 신청 취소/);

  // 1-click cancel
  h.clickSelector("data-auto", "cancel");
  await flushMicrotasks();
  assert.equal(posts.length, 2);
  assert.match(posts[1].url, /\/api\/killrace\/auto\/cancel$/);

  // My tier & allocation card
  const myTierHtml = h.getEl("myTierBody").innerHTML;
  assert.match(myTierHtml, /\.\.\/assets\/tiers\/t2\.webp/);
  assert.match(myTierHtml, /2T 그랜드마스터/);
  assert.match(myTierHtml, /개인 할당 목표 40점 · 약 18킬/);
  assert.match(myTierHtml, /4\.50/);

  // Clan tier table + filter + search
  assert.match(h.getEl("homeTierBody").innerHTML, /Alpha1/);
  assert.match(h.getEl("homeTierBody").innerHTML, /class="me-tag">나<\/span>/);
  h.clickSelector("data-tfilter", "home", { "data-tval": "3" });
  assert.equal(h.getEl("homeTierBody").innerHTML.includes("Alpha1"), false);
  assert.match(h.getEl("homeTierBody").innerHTML, /Beta2/);

  // Reset filter to all & search
  h.clickSelector("data-tfilter", "home", { "data-tval": "all" });
  h.getEl("homeTierSearch").value = "gamma";
  (h.getEl("homeTierSearch")._listeners.input || []).forEach((fn) => fn.call(h.getEl("homeTierSearch")));
  assert.match(h.getEl("homeTierBody").innerHTML, /Gamma9/);
  assert.equal(h.getEl("homeTierBody").innerHTML.includes("Beta2"), false);

  // Leaderboard TOP 5 & Recent Round summary
  assert.match(h.getEl("homeLbList").innerHTML, /AceOne/);
  assert.match(h.getEl("homeLbList").innerHTML, /UNTOUCHABLE/);
  assert.match(h.getEl("recentRoundList").innerHTML, /1팀/);
  assert.match(h.getEl("recentRoundList").innerHTML, /96점/);
});

test("killrace/index.html shows compact 1-line inline banner only when logged in without linked Steam nick, never hiding home cards", async () => {
  const h = createHubHarness({
    local: { kr_token: "unlinked-jwt" },
    onFetch: async (url) => {
      if (url.includes("/api/killrace/me/standing")) return { ok: true, status: 200, json: async () => ({ linked: false }) };
      if (url.includes("/api/killrace/me")) return { ok: true, status: 200, json: async () => ({ member: { linked: false, needsConsent: false } }) };
      if (url.includes("/api/killrace/apply")) return { ok: true, status: 200, json: async () => ({ label: "8회", closed: true, count: 20, cap: 20 }) };
      if (url.includes("/api/killrace/auto/session")) return { ok: true, status: 200, json: async () => ({ session: { id: "s-0", status: "open", counts: { confirmed: 0, checkedIn: 0, waiting: 0 }, entries: [] } }) };
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });
  await flushMicrotasks();

  assert.equal(h.getEl("panel-home").hidden, false);
  assert.equal(h.getEl("unlinkedBanner").hidden, false);
  assert.match(h.getEl("unlinkedBannerText").innerHTML, /스팀 닉 미연결/);
  assert.equal(h.getEl("heroCard").hidden, false);
  assert.equal(h.getEl("heroCount").textContent, "0명 신청 중");
  assert.equal(h.getEl("heroTitle").textContent.includes("8회"), false);
  assert.equal(h.getEl("myTierCard").hidden, false);
  assert.equal(h.getEl("clanTiersCard").hidden, false);
  assert.equal(h.getEl("leaderboardCard").hidden, false);
});

test("killnaegi.html connects to live /api/killrace/auto/session 1-click flow and NEVER falsely shows 신청 마감 from closed legacy event #8", async () => {
  const now = Date.now();
  const posts = [];
  let signedUp = false;

  const h = createKillnaegiApplyHarness({
    local: { kr_token: "jwt-ok" },
    onFetch: async (url, opts = {}) => {
      if (opts.method === "POST") {
        posts.push({ url, body: JSON.parse(opts.body) });
        if (url.includes("/api/killrace/auto/signup")) signedUp = true;
        if (url.includes("/api/killrace/auto/cancel")) signedUp = false;
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes("/api/killrace/me")) {
        return { ok: true, status: 200, json: async () => ({ member: { ign: "Alpha1", linked: true } }) };
      }
      if (url.includes("/api/killrace/auto/session")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            session: {
              id: "auto-88",
              title: "자율 킬내기 모집 중",
              status: "open",
              startAt: now + 30 * 60000,
              endAt: now + 150 * 60000,
              counts: { confirmed: signedUp ? 5 : 4, checkedIn: 1, waiting: 0 },
              entries: [{ pubgName: "Beta2", tier: 3, role: "confirmed" }],
              me: signedUp ? { signedUp: true, role: "confirmed", checkedIn: false } : { signedUp: false },
            },
          }),
        };
      }
      if (url.includes("/api/killrace/apply")) {
        // Legacy closed event #8
        return {
          ok: true,
          status: 200,
          json: async () => ({ label: "8회", closed: true, count: 20, cap: 20, waiting: 0, list: [] }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();

  // Must NOT show false "신청 마감" and legacy form stays hidden
  assert.equal(h.getEl("countLine").innerHTML.includes("신청이 마감됐어요"), false);
  assert.equal(h.getEl("deadlineChip").innerHTML.includes("신청 마감"), false);
  assert.equal(h.getEl("apply").hidden, true);
  assert.match(h.getEl("autoApplySt").textContent, /참가 모집 중/);
  assert.match(h.getEl("autoApplyActs").innerHTML, /⚡ 1클릭 참가 신청/);

  // 1-click signup & cancel without filling legacy form fields
  h.clickAuto("signup", "confirmed");
  await flushMicrotasks();
  assert.equal(posts.length, 1);
  assert.match(posts[0].url, /\/api\/killrace\/auto\/signup$/);
  assert.equal(posts[0].body.sessionId, "auto-88");
  assert.match(h.getEl("autoApplyActs").innerHTML, /❌ 신청 취소/);

  h.clickAuto("cancel");
  await flushMicrotasks();
  assert.equal(posts.length, 2);
  assert.match(posts[1].url, /\/api\/killrace\/auto\/cancel$/);
});

test("killnaegi-app.html links to /killrace/ hub and orders schedule/signup -> my tier -> clan tiers -> leaderboard", () => {
  assert.match(APP_HTML, /href="killrace\/"[^>]*>.*내 상금 · 기프티콘 · 코인 허브/);

  const homeStart = APP_HTML.indexOf('id="v-home"');
  const homeEnd = APP_HTML.indexOf('id="v-board"');
  const homeSection = APP_HTML.slice(homeStart, homeEnd);

  const idxAuto = homeSection.indexOf('id="autoCard"');
  const idxMyTier = homeSection.indexOf('id="homeMyTierCard"');
  const idxClanTiers = homeSection.indexOf('id="homeClanTiersCard"');
  const idxTop = homeSection.indexOf('id="topCard"');

  assert.ok(idxAuto > 0 && idxMyTier > idxAuto && idxClanTiers > idxMyTier && idxTop > idxClanTiers,
    "killnaegi-app.html #v-home must order autoCard -> homeMyTierCard -> homeClanTiersCard -> topCard");
});

test("distinct PC wide dashboard (>= 960px) vs Mobile fixed bottom nav (< 960px) across killrace/, killnaegi-app.html, and killnaegi.html", () => {
  // killrace/app.css + index.html
  assert.match(HUB_CSS, /@media\s*\(min-width:\s*960px\)/);
  assert.match(HUB_CSS, /--shell:\s*1320px/);
  assert.match(HUB_CSS, /\.pc-dashboard\{grid-template-columns:/);
  assert.match(HUB_CSS, /@media\s*\(max-width:\s*959px\)/);
  assert.match(HUB_CSS, /\.mobile-nav\{display:block;position:fixed;/);
  assert.match(HUB_HTML, /class="pc-dashboard"/);
  assert.match(HUB_HTML, /class="mobile-nav"/);

  // killnaegi-app.html
  assert.match(APP_HTML, /@media\s*\(min-width:\s*960px\)/);
  assert.match(APP_HTML, /\.tabbar\{display:none !important;\}/);
  assert.match(APP_HTML, /max-width:1320px/);
  assert.match(APP_HTML, /\.home-pc-grid\{grid-template-columns:/);
  assert.match(APP_HTML, /@media\s*\(max-width:\s*959px\)/);

  // killnaegi.html
  assert.match(APPLY_HTML, /@media\s*\(min-width:\s*960px\)/);
  assert.match(APPLY_HTML, /\.kn-grid\{grid-template-columns:/);
  assert.match(APPLY_HTML, /@media\s*\(max-width:\s*959px\)/);
  assert.match(APPLY_HTML, /class="mobile-nav"/);
});

test("killnaegi-board.html ?obs=1 overlay mode remains 100% untouched", () => {
  assert.match(BOARD_HTML, /body\.obs \.v4-chip/);
  assert.match(BOARD_HTML, /body\.obs #t25Warn/);
  assert.match(BOARD_HTML, /obs-goal/);
});
