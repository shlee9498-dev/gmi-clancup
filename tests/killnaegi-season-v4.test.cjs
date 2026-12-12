"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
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

function createTiersHarness({ search = "", onFetch }) {
  const elements = new Map();
  const idRe = /\bid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(TIERS_HTML)) !== null) elements.set(m[1], makeElement(m[1]));
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  getEl("cardModal").hidden = true;
  getEl("cutInfoBanner").hidden = true;
  getEl("batchResultWrap").hidden = true;

  const docListeners = {};
  const copied = [];
  const document = {
    title: "",
    body: { style: {} },
    getElementById: getEl,
    createElement: (tag) => makeElement(tag),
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
    navigator: {
      clipboard: {
        writeText: (txt) => {
          copied.push(txt);
          return Promise.resolve();
        },
      },
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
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
    copied,
    clickSeason(mode) {
      const target = {
        closest: (sel) =>
          sel === "[data-tier-season]"
            ? { getAttribute: (k) => (k === "data-tier-season" ? mode : null) }
            : null,
      };
      (docListeners.click || []).forEach((fn) => fn({ target, preventDefault() {} }));
    },
    fire(id, type) {
      const el = getEl(id);
      (el._listeners[type] || []).forEach((fn) => fn.call(el, { target: el, preventDefault() {} }));
    },
  };
}

function createHubHarness({ hash = "", onFetch }) {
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

  const sandbox = {
    console, Date, Math, JSON, Number, String, Boolean, Array, Object, RegExp, Error, Promise,
    URLSearchParams, encodeURIComponent, decodeURIComponent, isFinite, isNaN,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    document,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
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
  for (const script of extractInlineScripts(HUB_HTML)) vm.runInContext(script, ctx);

  return {
    getEl,
    clickSeason(mode) {
      const target = {
        getAttribute: (k) => (k === "data-tseason" ? mode : null),
        closest: (sel) => (sel === "[data-tseason]" ? target : null),
      };
      (docListeners.click || []).forEach((fn) => fn({ target, preventDefault() {} }));
    },
  };
}

test("1:9 tier formula, switches (oneTierStepLimit & timeCutMode), 12/12 cutInfo, current vs archive toggle, provisional & step-cap badges, 첫참가 safety", async () => {
  const fetched = [];
  const h = createTiersHarness({
    onFetch: async (url) => {
      fetched.push(url);
      if (url.includes("/api/killrace/events")) {
        return { ok: true, status: 200, json: async () => ({ officialSinceEventId: 10, currentId: 12, events: [] }) };
      }
      if (url.includes("/api/killrace/tiers?season=current")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            config: { oneTierStepLimit: true, timeCutMode: "start_only" },
            cutInfo: {
              label: "12/12 깐부전 92점 돌파 컷",
              excludedCount: 2,
              note: "92점 돌파 이후 경기는 비파괴 「제외」 처리돼요.",
            },
            list: [
              { ign: "VeteranAce", tier: 1, rank: 1, personalScore: 8.8, kills: 24, avgDmg: 480, games: 12, provisional: false },
              { ign: "StepCappedPro", tier: 2, rawTier: 1, stepCapped: true, rank: 2, personalScore: 7.4, kills: 18, avgDmg: 410, games: 10, provisional: false },
              { ign: "ProvFiveGames", tier: 4, rank: 3, personalScore: 5.1, kills: 8, avgDmg: 290, games: 4 },
              { ign: "ExplicitProv", tier: 5, rank: 4, personalScore: 4.0, kills: 7, avgDmg: 250, games: 8, provisional: true },
              { ign: "ZeroRecordFirst", tier: null, isFirstParticipation: true, tierLabel: "첫참가", games: 0 },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/tiers?season=archive")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            config: { oneTierStepLimit: true, timeCutMode: "hard" },
            list: [
              { ign: "LegacyOne", tier: 1, rank: 1, personalScore: 7.9, kills: 40, avgDmg: 430, games: 25, provisional: false },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();

  // Default loads ?season=current
  assert.ok(fetched.some((u) => u.includes("/api/killrace/tiers?season=current")));
  assert.equal(h.getEl("seasonTabCurrent").getAttribute("aria-pressed"), "true");
  assert.equal(h.getEl("seasonTabArchive").getAttribute("aria-pressed"), "false");

  // Switches & 12/12 cutInfo rendered cleanly
  assert.match(h.getEl("swStepCap").textContent, /한 번에 한 칸 승급 제한: ON/);
  assert.match(h.getEl("swTimeCut").textContent, /안 1 노래방룰/);
  assert.equal(h.getEl("cutInfoBanner").hidden, false);
  assert.match(h.getEl("cutInfoBanner").innerHTML, /12\/12 깐부전 92점 돌파 컷 적용/);
  assert.match(h.getEl("cutInfoBanner").innerHTML, /비파괴 「제외」/);

  // Ladder renders provisional (<=5 games & explicit provisional:true), step-cap badge, 첫참가, and ZERO NaN티어
  const ladder = h.getEl("tiersStack").innerHTML;
  assert.match(ladder, /StepCappedPro[\s\S]*?1칸 승급 제한/);
  assert.match(ladder, /원래 산출 1T → 2T/);
  assert.match(ladder, /ProvFiveGames[\s\S]*?class="p-prov-tag">잠정<\/span>/);
  assert.match(ladder, /ExplicitProv[\s\S]*?class="p-prov-tag">잠정<\/span>/);
  assert.match(ladder, /ZeroRecordFirst[\s\S]*?첫참가/);
  assert.equal(ladder.includes("NaN"), false, "ladder must never render NaN");

  // VeteranAce (12 games, provisional:false) must NOT have 잠정 tag
  const vetIdx = ladder.indexOf("VeteranAce");
  const vetRow = ladder.slice(vetIdx, ladder.indexOf("</button>", vetIdx));
  assert.equal(vetRow.includes("p-prov-tag"), false, "VeteranAce with 12 games must not show 잠정 badge");

  // Toggle to Past Season Archive (1~8회 · 배치고사 참고용)
  h.clickSeason("archive");
  await flushMicrotasks();
  assert.ok(fetched.some((u) => u.includes("/api/killrace/tiers?season=archive")));
  assert.equal(h.getEl("seasonTabArchive").getAttribute("aria-pressed"), "true");
  assert.match(h.getEl("seasonBanner").textContent, /지난 시즌 보관 \(1~8회 · 배치고사 참고용\)/);
  assert.match(h.getEl("tiersStack").innerHTML, /LegacyOne/);
  assert.match(h.getEl("swTimeCut").textContent, /안 2 도중 컷/);
});

test("killrace/index.html supports current vs archive toggle, provisional & step-cap tags, switches, and 12/12 cutInfo", async () => {
  const fetched = [];
  const h = createHubHarness({
    onFetch: async (url) => {
      fetched.push(url);
      if (url.includes("/api/killrace/tiers?season=current")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            config: { oneTierStepLimit: true, timeCutMode: "start_only" },
            cutInfo: { label: "12/12 깐부전 92점 돌파 컷", excludedCount: 1 },
            list: [
              { ign: "CurStep", tier: 3, rawTier: 2, stepCapped: true, rank: 2, games: 8, provisional: false },
              { ign: "CurProv", tier: 5, rank: 4, games: 3 },
              { ign: "CurFirst", tier: null, isFirstParticipation: true, tierLabel: "첫참가" },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/tiers?season=archive")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            list: [{ ign: "PastHero", tier: 2, rank: 1, games: 19, provisional: false }],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "{}" };
    },
  });

  await flushMicrotasks();
  assert.match(h.getEl("homeTierSwitches").innerHTML, /1칸 승급 제한 ON/);
  assert.match(h.getEl("homeTierSwitches").innerHTML, /안 1 노래방룰/);
  assert.equal(h.getEl("homeCutInfo").hidden, false);
  assert.match(h.getEl("homeCutInfo").innerHTML, /12\/12 깐부전 92점 돌파 컷/);

  const homeHtml = h.getEl("homeTierBody").innerHTML;
  assert.match(homeHtml, /CurStep[\s\S]*?1칸 승급 제한/);
  assert.match(homeHtml, /CurProv[\s\S]*?잠정/);
  assert.match(homeHtml, /class="tier-badge first">첫참가<\/span>[\s\S]*?CurFirst/);
  assert.equal(homeHtml.includes("NaN"), false);

  h.clickSeason("archive");
  await flushMicrotasks();
  assert.ok(fetched.some((u) => u.includes("/api/killrace/tiers?season=archive")));
  assert.match(h.getEl("homeTierBody").innerHTML, /PastHero/);
});

test("dual 1~8T / 1~9T placement conversion table & 100+ bulk batch placement UI helper + POST /api/killrace/placement/batch + TSV copy", async () => {
  let batchPayload = null;
  const h = createTiersHarness({
    onFetch: async (url, opts = {}) => {
      if (url.includes("/api/killrace/placement/table")) {
        return { ok: false, status: 404, json: async () => ({}) }; // exercise built-in fallback table
      }
      if (url.includes("/api/killrace/placement/batch") && opts.method === "POST") {
        batchPayload = JSON.parse(opts.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: batchPayload.entries.map((e, i) => ({
              discordNick: e.discordNick,
              steamNick: e.steamNick,
              appliedSeason: i === 0 ? "S44 (28판)" : "기록부족",
              avgDmg: i === 0 ? 360 : null,
              tier8: i === 0 ? 3 : 8,
              tier9: i === 0 ? 3 : null,
              provisional: true,
              isFirstParticipation: i !== 0,
            })),
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();

  // Built-in fallback dual 1~8T / 1~9T placement table rendered with 20+ games rule & 9T owner confirmation note
  const tableHtml = h.getEl("placementTableBody").innerHTML;
  assert.match(TIERS_HTML, /20판 이상/);
  assert.match(tableHtml, /1T 챌린저/);
  assert.match(tableHtml, /8T 실버/);
  assert.match(tableHtml, /9T 브론즈 \(첫참가\/기록부족\)/);
  assert.match(tableHtml, /오너 확인 대기/);

  // Generate 120 rows (45기 100명+ bulk placement test) with header line + CSV/TSV mix
  const lines = ["디코닉, 스팀닉"];
  for (let i = 1; i <= 120; i++) {
    lines.push(i % 2 === 0 ? `테스터${i}\tSteamUser_${i}` : `테스터${i}, SteamUser_${i}`);
  }
  const helper = h.sandbox.__placementHelpers;
  const parsed = helper.parseBatchInput(lines.join("\n"));
  assert.equal(parsed.entries.length, 120);
  assert.equal(parsed.errors.length, 0);

  // Client validation rejects malformed lines cleanly
  const badParsed = helper.parseBatchInput("디코닉만있음\n정상디코, 정상스팀");
  assert.equal(badParsed.entries.length, 1);
  assert.equal(badParsed.errors.length, 1);

  // Run batch placement via DOM UI with 120 entries
  h.getEl("batchPlacementInput").value = lines.join("\n");
  h.fire("batchPlacementInput", "input");
  assert.equal(h.getEl("batchInputCount").textContent, "120명 입력됨");

  h.fire("batchRunBtn", "click");
  await flushMicrotasks();

  assert.ok(batchPayload, "should POST /api/killrace/placement/batch");
  assert.equal(batchPayload.entries.length, 120);
  assert.equal(h.getEl("batchResultWrap").hidden, false);
  assert.match(h.getEl("batchResultBody").innerHTML, /SteamUser_1/);
  assert.match(h.getEl("batchResultBody").innerHTML, /SteamUser_120/);
  assert.equal(h.getEl("batchCopyTsvBtn").disabled, false);

  // Copy TSV produces 121 lines (header + 120 rows)
  h.fire("batchCopyTsvBtn", "click");
  await flushMicrotasks();
  assert.equal(h.copied.length, 1);
  assert.equal(h.copied[0].split("\n").length, 121);
  assert.match(h.copied[0], /디코닉\t스팀닉/);
  assert.match(h.copied[0], /SteamUser_120/);
});

test("season comprehensive metrics (40/40/20, min 5 participations, 상금 0) & canonical 4 season rewards (ZERO 원포인트/레슨 1회 across entire repo)", async () => {
  // 1. Repo-wide check: ZERO mentions of 원포인트 or 레슨 1회 anywhere in repo (excluding this test file itself)
  const selfPath = path.resolve(__filename);
  const violations = [];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === ".git" || ent.name === "node_modules") continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (full !== selfPath && /\.(html|js|cjs|mjs|css|md|txt|json)$/i.test(ent.name)) {
        const txt = fs.readFileSync(full, "utf8");
        if (/원포인트|레슨\s*1회/.test(txt)) violations.push(path.relative(ROOT, full));
      }
    }
  }
  walk(ROOT);
  assert.deepEqual(violations, [], `Found forbidden legacy reward copy in: ${violations.join(", ")}`);

  // 2. Metrics & defensive reward filter test via VM harness
  const h = createTiersHarness({
    onFetch: async (url) => {
      if (url.includes("/api/killrace/season/metrics")) {
        return { ok: true, status: 200, json: async () => ({ minParticipations: 5, rankings: [] }) };
      }
      if (url.includes("/api/killrace/season/rewards")) {
        // Even if legacy API returned 원포인트 레슨, UI defensively strips it!
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rewards: [
              { name: "리플 피드백권", desc: "자기 판 리플 1판 피드백" },
              { name: "킬내기 벌칙 방어권", desc: "다음 킬내기 벌칙 1회 면제 · 사용 시 소멸 · 한 시즌 최대 1장 · 유비서 개수 관리" },
              { name: "시즌 칭호 역할", desc: "시즌 종합지표 달성자 전용 역할" },
              { name: "협찬품 추첨권", desc: "클랜 협찬품 추첨 응모권" },
              { name: "무리 원포인트 레슨 1회", desc: "구 보상" },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();

  // Metrics 40/40/20 + min 5 + 상금 0
  assert.match(TIERS_HTML, /40%[\s\S]*?① 참여 횟수/);
  assert.match(TIERS_HTML, /40%[\s\S]*?② 성장/);
  assert.match(TIERS_HTML, /20%[\s\S]*?③ 최종 티어/);
  assert.match(TIERS_HTML, /최소 참여 5회 이상/);
  assert.match(TIERS_HTML, /상금 0/);
  assert.match(h.getEl("seasonMetricsBody").innerHTML, /데이터 축적 중/);

  // Canonical 4 rewards rendered & legacy 원포인트 stripped
  const rwHtml = h.getEl("seasonRewardsList").innerHTML;
  assert.match(rwHtml, /리플 피드백권/);
  assert.match(rwHtml, /자기 판 리플 1판 피드백/);
  assert.match(rwHtml, /킬내기 벌칙 방어권/);
  assert.match(rwHtml, /한 시즌 최대 1장/);
  assert.match(rwHtml, /유비서 개수 관리/);
  assert.match(rwHtml, /시즌 칭호 역할/);
  assert.match(rwHtml, /협찬품 추첨권/);
  assert.equal(/원포인트|레슨\s*1회/.test(rwHtml), false, "legacy 원포인트 레슨 must NEVER render");
});

test("schedule (12/13 22시 2회차 미개최 클랜회의) & concurrent 2-party rules documented cleanly in killnaegi.html", () => {
  assert.match(APPLY_HTML, /12\/13\(일\) 22시 2회차 미개최 \(클랜회의\)/);
  assert.match(APPLY_HTML, /20시 \/ 21시 동시 2파티 운영 규칙/);
  assert.match(APPLY_HTML, /1인 1일 1판/);
  assert.match(APPLY_HTML, /식스맨 대기/);
  assert.match(APPLY_HTML, /킬내기-1/);
  assert.match(APPLY_HTML, /킬내기-2/);
  assert.match(APPLY_HTML, /8명 미만 시 시작 1시간 전 자동 취소/);
  assert.match(APPLY_HTML, /16명 초과 시 4:4 \/ 4:4 깐부전 자동 묶기/);
  assert.match(APPLY_HTML, /진행자 1명 필수/);
  // Existing DOM selectors preserved for killnaegi-app.html loadRules()
  assert.match(APPLY_HTML, /id="rules"/);
  assert.match(APPLY_HTML, /id="faq"/);
});

test("HARD SAFETY GATE: zero changes to killrace/prize.html, preserved body.obs hide rules in killnaegi-board.html, and zero .rookie-tag CSS in killnaegi-app.html", () => {
  const diffFiles = execFileSync("git", ["diff", "--name-only", "origin/main"], { cwd: ROOT, encoding: "utf8" })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  assert.equal(diffFiles.includes("killrace/prize.html"), false, "killrace/prize.html must NEVER be modified");
  const boardHtml = fs.readFileSync(path.join(ROOT, "killnaegi-board.html"), "utf8");
  assert.match(boardHtml, /body\.obs #hostCard/, "killnaegi-board.html must preserve OBS admin-hiding rules");
  assert.equal(APP_HTML.includes(".rookie-tag"), false, "killnaegi-app.html must keep v4.1 rookie stigma suppression");
});
