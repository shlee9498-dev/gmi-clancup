"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const DUAL_JS_PATH = path.join(ROOT, "killrace", "unmanned-dual.js");
const DUAL_CSS_PATH = path.join(ROOT, "killrace", "unmanned-dual.css");
const HUB_HTML_PATH = path.join(ROOT, "killrace", "index.html");
const dual = require(DUAL_JS_PATH);

function flushMicrotasks() {
  return new Promise((resolve) =>
    setImmediate(() => setImmediate(() => setImmediate(() => setImmediate(resolve))))
  );
}

function makeEl(id) {
  return {
    id,
    value: "",
    innerHTML: "",
    textContent: "",
    hidden: false,
    disabled: false,
    className: "",
    parentElement: { hidden: false, parentElement: { hidden: false } },
    focus() {},
    click() {},
  };
}

function createControllerHarness({ token = "test-jwt", onFetch }) {
  const els = new Map();
  [
    "unmannedSessionsMount",
    "dualAccountMount",
    "accountDualMount",
    "myTierPlatformMount",
    "myTierBody",
    "homePlatformTabsMount",
    "fullPlatformTabsMount",
    "teamPreviewMount",
    "quickNickModalMount",
    "homeTierSeasonToggle",
    "homeTierSwitches",
    "homeCutInfo",
    "homeTierFilters",
    "homeTierSearch",
    "homeTierBody",
    "fullTierFilters",
    "fullTierSearch",
    "fullTierBody",
  ].forEach((id) => els.set(id, makeEl(id)));

  const getEl = (id) => {
    if (!els.has(id)) els.set(id, makeEl(id));
    return els.get(id);
  };

  const docListeners = {};
  const doc = {
    hidden: false,
    visibilityState: "visible",
    getElementById: getEl,
    querySelector: () => null,
    addEventListener(type, fn) {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
  };

  const win = {
    document: doc,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    fetch: (url, opts = {}) => Promise.resolve(onFetch(String(url), opts)),
    KR: {
      API: "http://localhost:4321",
      token: () => token,
      login: () => {},
      api: (apiPath, body, method) => {
        const m = method || (body ? "POST" : "GET");
        return Promise.resolve(
          onFetch("http://localhost:4321" + apiPath, {
            method: m,
            body: body ? JSON.stringify(body) : undefined,
          })
        ).then((r) =>
          r.json().then((j) => ({
            ok: r.ok,
            status: r.status,
            body: j,
            code: j && (j.code || (j.error && j.error.code)) || null,
          }))
        );
      },
    },
  };

  const ctrl = dual.createController(win, doc);

  function clickAttr(attrName, attrVal, extra = {}) {
    const target = {
      disabled: false,
      getAttribute: (k) => (k === attrName ? attrVal : (extra[k] ?? null)),
      closest: (sel) => (sel === `[${attrName}]` ? target : null),
    };
    (docListeners.click || []).forEach((fn) => fn({ target, preventDefault() {} }));
  }

  function inputAttr(attrName, attrVal, value) {
    const target = {
      value,
      getAttribute: (k) => (k === attrName ? attrVal : null),
    };
    (docListeners.input || []).forEach((fn) => fn({ target }));
  }

  return { ctrl, getEl, clickAttr, inputAttr };
}

test("unmanned-dual.js passes node --check and killrace/index.html links dedicated CSS/JS with minimal diff", () => {
  execFileSync(process.execPath, ["--check", DUAL_JS_PATH], { stdio: "pipe" });
  assert.ok(fs.existsSync(DUAL_CSS_PATH), "killrace/unmanned-dual.css should exist");
  const hubHtml = fs.readFileSync(HUB_HTML_PATH, "utf8");
  assert.match(hubHtml, /href="unmanned-dual\.css"/);
  assert.match(hubHtml, /src="unmanned-dual\.js"/);

  // Conflict-avoidance gate against Item #206 PR #147
  const diffFiles = execFileSync("git", ["diff", "--name-only", "origin/main"], { cwd: ROOT, encoding: "utf8" })
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const forbidden of ["killnaegi-app.html", "killnaegi-board.html", "killnaegi-tiers.html", "killnaegi.html", "killrace/prize.html"]) {
    assert.equal(diffFiles.includes(forbidden), false, `${forbidden} must remain untouched to avoid conflicts`);
  }
});

test("Part B platform naming (스팀/카카오), 3-stage Kakao provisional tier fallback, and 1.5T preservation", () => {
  assert.equal(dual.platformLabel("steam"), "스팀");
  assert.equal(dual.platformLabel("kakao"), "카카오");
  assert.equal(dual.platformBracket("steam"), "[스팀]");
  assert.equal(dual.platformBracket("kakao"), "[카카오]");

  // Case 1: Kakao official record >= 1
  const c1 = dual.resolvePlatformTier({ kakaoTier: 3, kakaoGames: 4, steamTier: 2 }, "kakao");
  assert.equal(c1.tierKey, "3");
  assert.equal(c1.label, "3T");
  assert.equal(c1.isProvisionalSteam, false);
  assert.equal(c1.goal, 33);
  assert.equal(c1.deathPenalty, -4);

  // Case 2: Kakao 0 games + Steam 1.5T (e.g., 무리 GmI_academyMRI) -> 1.5T (임시·스팀) without rounding loss
  const c2 = dual.resolvePlatformTier({ kakaoGames: 0, steamTier: 1.5 }, "kakao");
  assert.equal(c2.tierKey, "1.5");
  assert.equal(c2.label, "1.5T (임시·스팀)");
  assert.equal(c2.shortLabel, "1.5T*");
  assert.equal(c2.isProvisionalSteam, true);
  assert.equal(c2.goal, 57);
  assert.equal(c2.allot, 72);
  assert.equal(c2.deathPenalty, -5);

  // Case 3: Neither Kakao nor Steam record -> 배치전(임시 7T)
  const c3 = dual.resolvePlatformTier({ kakaoGames: 0 }, "kakao");
  assert.equal(c3.tierKey, "unplaced");
  assert.equal(c3.label, "배치전(임시 7T)");
  assert.equal(c3.isUnplaced, true);
  assert.equal(c3.goal, 14);
  assert.equal(c3.allot, 17);
  assert.equal(c3.deathPenalty, -2);

  // Privacy guard: raw Discord snowflake IDs are never exposed as display names
  assert.equal(dual.sanitizeDisplayNick({ discordName: "123456789012345678", pubgName: "GmI_Muri" }), "GmI_Muri");
  assert.equal(dual.sanitizeDisplayNick({ discordName: "무리", pubgName: "GmI_academyMRI" }), "무리");
});

test("Part B §4-1 formation cuts (0~7 hold, 4:4, 4:4:4, large 4~6 teams), captain tie-breaker, team naming, and goal score sum", () => {
  assert.equal(dual.computeFormatPlan(7).mode, "hold");
  assert.equal(dual.computeFormatPlan(7).needMore, 1);

  const f10 = dual.computeFormatPlan(10);
  assert.equal(f10.mode, "4v4");
  assert.equal(f10.teamCount, 2);
  assert.equal(f10.confirmedCount, 8);
  assert.equal(f10.sixmanCount, 2);

  const f14 = dual.computeFormatPlan(14);
  assert.equal(f14.mode, "4v4v4");
  assert.equal(f14.teamCount, 3);
  assert.equal(f14.confirmedCount, 12);
  assert.equal(f14.sixmanCount, 2);

  const f26 = dual.computeFormatPlan(26);
  assert.equal(f26.mode, "large");
  assert.equal(f26.teamCount, 6);
  assert.equal(f26.confirmedCount, 24);
  assert.equal(f26.sixmanCount, 2);

  // Captain tie-breaker: official tier beats provisional at same tier, then higher avgContribution
  const cap = dual.pickCaptain(
    [
      { discordName: "임시유저", steamTier: 2, kakaoGames: 0, avgContribution: 90, signedUpAt: 1000 },
      { discordName: "공식후발", kakaoTier: 2, kakaoGames: 5, avgContribution: 85, signedUpAt: 2000 },
      { discordName: "공식낮음", kakaoTier: 2, kakaoGames: 5, avgContribution: 60, signedUpAt: 500 },
    ],
    "kakao"
  );
  assert.equal(cap.discordName, "공식후발");

  // Team preview model: team name = captainName + '팀', voice room, goal sum, 🟢확정 & penalty
  const model = dual.buildTeamPreviewModel({
    id: "sess-kakao-1",
    slot: "tomorrow",
    title: "내일 카배 무인 킬내기",
    platform: "kakao",
    botStatus: "confirmed",
    penaltyText: "진 팀 내일 모닝 인증",
    teams: [
      {
        members: [
          { discordName: "무리", steamTier: 1.5, kakaoGames: 0, points: 70 },
          { discordName: "하늘", kakaoTier: 3, kakaoGames: 5, points: 36 },
          { discordName: "바다", kakaoTier: 5, kakaoGames: 4, points: 25 },
          { discordName: "새벽", kakaoGames: 0, points: 14 },
        ],
        score: 145,
      },
      {
        members: [
          { discordName: "태풍", kakaoTier: 2, kakaoGames: 6, points: 40, zeroContribDeaths: 1 },
          { discordName: "구름", kakaoTier: 4, kakaoGames: 3, points: 24, timedOutMatches: 1 },
          { discordName: "별빛", kakaoTier: 6, kakaoGames: 2, points: 15 },
          { discordName: "달빛", kakaoTier: 8, kakaoGames: 2, points: 10 },
        ],
        score: 89,
      },
    ],
    sixman: [{ discordName: "여섯째", steamTier: 4, kakaoGames: 0 }],
  });

  assert.equal(model.teams[0].captainName, "무리");
  assert.equal(model.teams[0].teamName, "무리팀");
  assert.equal(model.teams[0].voiceRoom, "🔫│킬내기 1️⃣무리팀");
  // Goal sum: 1.5T(57) + 3T(33) + 5T(23) + unplaced(14) = 127
  assert.equal(model.teams[0].goalScore, 127);
  assert.equal(model.teams[0].isWinner, true);
  assert.equal(model.teams[1].teamName, "태풍팀");
  assert.equal(model.teams[1].isLoser, true);
  assert.equal(model.isConfirmed, true);
  assert.equal(model.sixman.length, 1);
  assert.equal(model.sixman[0].tierInfo.label, "4T (임시·스팀)");
  assert.equal(model.hasTimedOutMatch, true);
});

test("1-button join/cancel, inline 1-line Kakao nick modal -> auto-join, dual accounts, and Steam/Kakao separated tier tabs", async () => {
  const now = Date.now();
  const posts = [];
  const joined = { today: false, tomorrow: false };
  const accounts = { steamNick: "GmI_Muri", kakaoNick: "" };

  const h = createControllerHarness({
    onFetch: async (url, opts = {}) => {
      if (opts.method === "POST") {
        const body = JSON.parse(opts.body || "{}");
        posts.push({ url, body });
        if (url.endsWith("/api/killrace/player-accounts")) {
          if (body.platform === "kakao") accounts.kakaoNick = body.kakaoNick || body.nick;
          if (body.platform === "steam") accounts.steamNick = body.steamNick || body.nick;
          return { ok: true, status: 200, json: async () => ({ ok: true, accounts }) };
        }
        if (url.endsWith("/api/killrace/auto/join")) {
          if (body.slot === "today") joined.today = true;
          if (body.slot === "tomorrow") joined.tomorrow = true;
          return { ok: true, status: 200, json: async () => ({ ok: true, nick: accounts[body.platform + "Nick"] }) };
        }
        if (url.endsWith("/api/killrace/auto/cancel")) {
          if (body.slot === "today") joined.today = false;
          if (body.slot === "tomorrow") joined.tomorrow = false;
          return { ok: true, status: 200, json: async () => ({ ok: true }) };
        }
      }

      if (url.includes("/api/killrace/player-accounts")) {
        return { ok: true, status: 200, json: async () => ({ steamNick: accounts.steamNick, kakaoNick: accounts.kakaoNick }) };
      }
      if (url.includes("/api/killrace/auto/sessions")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            serverNow: now,
            sessions: [
              {
                id: "sess-today",
                slot: "today",
                title: "오늘 저녁 스팀 킬내기",
                platform: "steam",
                status: "open",
                startAt: now + 90 * 60000,
                endAt: now + 210 * 60000,
                me: { signedUp: joined.today, role: "confirmed" },
                entries: [
                  { discordName: "호랑이", pubgName: "TigerSteam", steamTier: 2, role: "confirmed" },
                  ...(joined.today ? [{ discordName: "무리", pubgName: "GmI_Muri", steamTier: 1.5, role: "confirmed", isMe: true }] : []),
                ],
                teams: [
                  {
                    members: [
                      { discordName: "호랑이", steamTier: 2, points: 48 },
                      { discordName: "여우", steamTier: 4, points: 30 },
                      { discordName: "늑대", steamTier: 6, points: 18 },
                      { discordName: "토끼", steamTier: 8, points: 12 },
                    ],
                    score: 108,
                  },
                  {
                    members: [
                      { discordName: "사자", steamTier: 2, points: 36, zeroContribDeaths: 1 },
                      { discordName: "곰돌", steamTier: 5, points: 20 },
                      { discordName: "독수리", steamTier: 6, points: 16 },
                      { discordName: "다람쥐", steamTier: 8, points: 10 },
                    ],
                    score: 82,
                  },
                ],
                sixman: [{ discordName: "대기일번", steamTier: 5 }],
                botStatus: "confirmed",
                penaltyText: "진 팀 클랜 공지 응원 댓글",
              },
              {
                id: "sess-tomorrow",
                slot: "tomorrow",
                title: "내일 저녁 카카오 킬내기",
                platform: "kakao",
                status: "open",
                startAt: now + 26 * 3600000,
                endAt: now + 28 * 3600000,
                me: { signedUp: joined.tomorrow, role: "confirmed" },
                entries: [
                  { discordName: "카배고수", kakaoNick: "KakaoPro", kakaoTier: 3, kakaoGames: 6, role: "confirmed" },
                  { discordName: "스팀이적", kakaoNick: "SteamToKakao", steamTier: 2, kakaoGames: 0, role: "confirmed" },
                ],
              },
            ],
          }),
        };
      }
      if (url.includes("/api/killrace/tiers?platform=kakao")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            list: [
              { discordName: "카배고수", kakaoNick: "KakaoPro", kakaoTier: 3, kakaoGames: 6, killsPerGame: 3.8, avgDmg: 520 },
              { discordName: "무리", kakaoNick: "GmI_academyMRI", steamNick: "GmI_Muri", steamTier: 1.5, kakaoGames: 0 },
              { discordName: "신규클랜원", kakaoNick: "NewKakao", kakaoGames: 0 },
            ],
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
  });

  await flushMicrotasks();

  // 1. Sessions rendered with unified Korean buttons & platform labels (ZERO raw English STEAM/KAKAO, ZERO 상금/돈/₩)
  const sessHtml = h.getEl("unmannedSessionsMount").innerHTML;
  assert.match(sessHtml, />오늘 참가</);
  assert.match(sessHtml, />내일 참가</);
  assert.match(sessHtml, />스팀</);
  assert.match(sessHtml, />카카오</);
  assert.match(sessHtml, /30분 전 마감/);
  assert.match(sessHtml, /임시·스팀/);
  assert.equal(/STEAM|KAKAO/.test(sessHtml), false, "UI must never show uppercase English STEAM/KAKAO");
  assert.equal(/상금|₩|\d+원/.test(sessHtml), false, "UI must never show prize/money/won copy");

  // 2. Preview card renders team name = captain + '팀', voice room, sixman, bot confirmed & penalty (ZERO 상금/돈/₩)
  const prevHtml = h.getEl("teamPreviewMount").innerHTML;
  assert.match(prevHtml, /호랑이팀/);
  assert.match(prevHtml, /사자팀/);
  assert.match(prevHtml, /🔫│킬내기 1️⃣호랑이팀/);
  assert.match(prevHtml, /대기 식스맨 \(1명\)/);
  assert.match(prevHtml, /🟢 봇 확정/);
  assert.match(prevHtml, /🎭 벌칙 대상 팀: 사자팀/);
  assert.equal(/상금|₩|\d+원/.test(prevHtml), false, "Preview card must never show prize/money/won copy");

  // 3. Click [오늘 참가] (Steam already registered) -> immediate POST /api/killrace/auto/join
  h.clickAttr("data-ud-act", "join", { "data-ud-sid": "sess-today", "data-ud-slot": "today", "data-ud-plat": "steam" });
  await flushMicrotasks();
  assert.equal(posts.length, 1);
  assert.match(posts[0].url, /\/api\/killrace\/auto\/join$/);
  assert.equal(posts[0].body.sessionId, "sess-today");
  assert.equal(posts[0].body.platform, "steam");
  assert.match(h.getEl("unmannedSessionsMount").innerHTML, />취소</);

  // 4. Click [취소] -> POST /api/killrace/auto/cancel
  h.clickAttr("data-ud-act", "cancel", { "data-ud-sid": "sess-today", "data-ud-slot": "today", "data-ud-plat": "steam" });
  await flushMicrotasks();
  assert.equal(posts.length, 2);
  assert.match(posts[1].url, /\/api\/killrace\/auto\/cancel$/);
  assert.equal(posts[1].body.sessionId, "sess-today");

  // 5. Click [내일 참가] (Kakao NOT registered) -> opens inline 1-line modal
  h.clickAttr("data-ud-act", "join", { "data-ud-sid": "sess-tomorrow", "data-ud-slot": "tomorrow", "data-ud-plat": "kakao" });
  await flushMicrotasks();
  const modalHtml = h.getEl("quickNickModalMount").innerHTML;
  assert.match(modalHtml, /배그 닉 한 줄만 적어 주세요/);
  assert.match(modalHtml, /GmI_academyMRI/);

  // Submit 1-line modal -> saves Kakao nick via POST /api/killrace/player-accounts AND auto-joins!
  h.getEl("udQuickNickInput").value = "GmI_academyMRI";
  h.clickAttr("data-ud-modal-submit", "1");
  await flushMicrotasks();
  assert.equal(posts.length, 4);
  assert.match(posts[2].url, /\/api\/killrace\/player-accounts$/);
  assert.equal(posts[2].body.platform, "kakao");
  assert.equal(posts[2].body.kakaoNick, "GmI_academyMRI");
  assert.match(posts[3].url, /\/api\/killrace\/auto\/join$/);
  assert.equal(posts[3].body.sessionId, "sess-tomorrow");
  assert.equal(posts[3].body.platform, "kakao");
  assert.equal(h.getEl("quickNickModalMount").innerHTML, "");

  // 6. Dual account UI displays both Steam & Kakao values
  const dualHtml = h.getEl("dualAccountMount").innerHTML;
  assert.match(dualHtml, /GmI_Muri/);
  assert.match(dualHtml, /GmI_academyMRI/);

  // 7. Switch to [카배 티어] tab on My Tier and Home Clan Tier -> separated Kakao table + 임시 배치(스팀 티어) badge
  h.clickAttr("data-ud-ptab", "my", { "data-ud-plat": "kakao" });
  const myKakaoHtml = h.getEl("myTierPlatformMount").innerHTML;
  assert.match(myKakaoHtml, /1\.5T \(임시·스팀\)/);
  assert.match(myKakaoHtml, /임시 배치\(스팀 티어\)/);
  assert.equal(h.getEl("myTierBody").hidden, true);

  h.clickAttr("data-ud-ptab", "home", { "data-ud-plat": "kakao" });
  const homeKakaoHtml = h.getEl("homePlatformTabsMount").innerHTML;
  assert.match(homeKakaoHtml, /카배 전용 티어 \(스팀 기록 미혼합\)/);
  assert.match(homeKakaoHtml, /GmI_academyMRI/);
  assert.match(homeKakaoHtml, /임시 배치\(스팀 티어\)/);
  assert.match(homeKakaoHtml, /배치전\(임시 7T\)/);
  assert.match(homeKakaoHtml, /카배고수/);

  // Search filter inside Kakao tab works
  h.inputAttr("data-ud-ksearch", "home", "academyMRI");
  const filteredKakaoHtml = h.getEl("homePlatformTabsMount").innerHTML;
  assert.match(filteredKakaoHtml, /GmI_academyMRI/);
  assert.equal(filteredKakaoHtml.includes("카배고수"), false);
});
