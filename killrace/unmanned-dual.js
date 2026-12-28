/* GmI 무인 킬내기 · 1버튼 참가/취소 · 스팀+카카오 듀얼 계정 · 플랫폼 분리 티어/임시배치 · 편성/결과 미리보기
 * 정본 기준: Part B (q_1797163 + q_1797165) & Item #206 (q_1797158~162)
 * - 사용자 UI 플랫폼 표기: 「스팀」 / 「카카오」 (영문 steam/kakao 원문 노출 0건)
 * - 버튼 3종 통일: 「오늘 참가」 · 「내일 참가」 · 「취소」
 * - 금지 문구 준수: 상금/돈/₩/금전 표현 0건 (점수·달성률·벌칙만 표시)
 * - 개인정보 보호: 디스코드 숫자 ID(15~25자리)·계좌·실명·토큰 노출 0건 */
(function (root) {
  "use strict";

  /* ── 정본 상수 (Item #206 + Part B §4) ── */
  var TIER_GOAL = {
    "1": 66, "1.5": 57, "2": 44, "3": 33, "4": 28,
    "5": 23, "6": 17, "7": 14, "8": 11, "9": 8, "unplaced": 14
  };
  var TIER_ALLOT = {
    "1": 83, "1.5": 72, "2": 55, "3": 42, "4": 35,
    "5": 29, "6": 21, "7": 17, "8": 14, "9": 10, "unplaced": 17
  };
  var TIER_DEATH_PENALTY = {
    "1": -5, "1.5": -5, "2": -4, "3": -4, "4": -3,
    "5": -3, "6": -2, "7": -2, "8": -1, "9": -1, "unplaced": -2
  };
  var TIER_RANK_ORDER = {
    "1": 1, "1.5": 1.5, "2": 2, "3": 3, "4": 4,
    "5": 5, "6": 6, "7": 7, "unplaced": 7, "8": 8, "9": 9
  };
  var TIER_KO = {
    "1": "챌린저", "1.5": "챌린저·준", "2": "그랜드마스터", "3": "마스터",
    "4": "다이아몬드", "5": "에메랄드", "6": "플래티넘", "7": "골드",
    "8": "실버", "9": "브론즈"
  };
  var NUM_EMOJI = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣"];
  var SNOWFLAKE_RE = /^\d{15,25}$/;
  var MISSING_ACCT_CODES = {
    no_registered_steam: true,
    no_registered_kakao: true,
    no_registered_account: true,
    account_required: true,
    missing_platform_account: true,
    platform_account_required: true
  };

  /* ── 순수 헬퍼 함수 (테스트 및 런타임 공용) ── */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function normPlatform(p) {
    var v = String(p == null ? "steam" : p).trim().toLowerCase();
    if (v === "kakao" || v === "kakaobg" || v === "카카오" || v === "카배") return "kakao";
    return "steam";
  }

  function platformLabel(p) {
    return normPlatform(p) === "kakao" ? "카카오" : "스팀";
  }

  function platformBracket(p) {
    return "[" + platformLabel(p) + "]";
  }

  function platformBadgeHtml(p, sm) {
    var key = normPlatform(p);
    var lbl = platformLabel(key);
    return '<span class="ud-plat ' + key + (sm ? " sm" : "") + '" data-platform="' + key + '">' + esc(lbl) + "</span>";
  }

  function cleanNick(v) {
    var s = String(v == null ? "" : v).trim();
    if (!s || SNOWFLAKE_RE.test(s)) return "";
    return s;
  }

  function sanitizeDisplayNick(entry) {
    if (!entry || typeof entry !== "object") return "참가자";
    var candidates = [
      entry.discordName,
      entry.discordNick,
      entry.discord,
      entry.displayName,
      entry.nick,
      entry.pubgName,
      entry.kakaoNick,
      entry.steamNick,
      entry.ign,
      entry.name
    ];
    for (var i = 0; i < candidates.length; i++) {
      var c = cleanNick(candidates[i]);
      if (c) return c;
    }
    return "참가자";
  }

  function toMs(v) {
    if (typeof v === "number" && isFinite(v)) return v;
    if (typeof v === "string" && v.trim()) {
      var n = Number(v);
      if (isFinite(n) && n > 100000000000) return n;
      var t = Date.parse(v);
      if (isFinite(t)) return t;
    }
    return null;
  }

  function two(n) { return (n < 10 ? "0" : "") + n; }

  function kstDate(ms) { return new Date(ms + 9 * 3600000); }

  function fmtKstDateTime(ms) {
    if (!isFinite(ms)) return "일정 미정";
    var d = kstDate(ms);
    var wk = "일월화수목금토".charAt(d.getUTCDay());
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "(" + wk + ") " + two(d.getUTCHours()) + ":" + two(d.getUTCMinutes());
  }

  function fmtKstHM(ms) {
    if (!isFinite(ms)) return "--:--";
    var d = kstDate(ms);
    return two(d.getUTCHours()) + ":" + two(d.getUTCMinutes());
  }

  function computeSignupDeadline(session) {
    if (!session || typeof session !== "object") return null;
    var explicit = toMs(session.signupCloseAt || session.closeAt || session.cutoffAt || session.deadlineAt);
    if (explicit != null) return explicit;
    var start = toMs(session.startAt || session.start);
    if (start != null) return start - 30 * 60 * 1000;
    return null;
  }

  function formatCountdown(remainMs) {
    if (!isFinite(remainMs) || remainMs <= 0) return "마감됨";
    var sec = Math.floor(remainMs / 1000);
    var d = Math.floor(sec / 86400);
    var h = Math.floor((sec % 86400) / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (d > 0) return d + "일 " + two(h) + ":" + two(m) + ":" + two(s);
    if (h > 0) return two(h) + ":" + two(m) + ":" + two(s);
    return two(m) + ":" + two(s);
  }

  function normalizeTierKey(raw) {
    if (raw === null || raw === undefined || raw === "") return "unplaced";
    var s = String(raw).trim();
    if (/배치전|첫참가|unplaced/i.test(s)) return "unplaced";
    var m = /^(\d+(?:\.\d+)?)\s*T?$/i.exec(s);
    var n = m ? Number(m[1]) : Number(raw);
    if (!isFinite(n) || n < 1 || n > 9) return "unplaced";
    if (Math.abs(n - 1.5) < 0.01) return "1.5";
    return String(Math.round(n));
  }

  function resolvePlatformTier(entry, platform) {
    var plat = normPlatform(platform);
    var e = entry && typeof entry === "object" ? entry : {};
    var src = String(e.tierSource || e.tier_source || e.placementType || "").trim().toLowerCase();

    if (plat === "kakao") {
      var explicitProv = e.provisionalFromSteam === true ||
        e.isProvisionalFromSteam === true ||
        e.steamFallback === true ||
        src === "steam_provisional" ||
        src === "steam_fallback" ||
        src === "provisional_steam";

      var kakaoGames = e.kakaoGames != null ? Number(e.kakaoGames)
        : (e.platform === "kakao" && e.games != null ? Number(e.games) : null);
      var kakaoRaw = e.kakaoTier != null ? e.kakaoTier
        : (!explicitProv && (kakaoGames == null || kakaoGames > 0) ? (e.relativeTier != null ? e.relativeTier : e.tier) : null);
      var kakaoKey = normalizeTierKey(kakaoRaw);

      if (!explicitProv && kakaoKey !== "unplaced" && (kakaoGames == null || kakaoGames > 0)) {
        return {
          tierKey: kakaoKey,
          tierNum: Number(kakaoKey),
          label: kakaoKey + "T",
          shortLabel: kakaoKey + "T",
          isProvisionalSteam: false,
          isUnplaced: false,
          goal: TIER_GOAL[kakaoKey],
          allot: TIER_ALLOT[kakaoKey],
          deathPenalty: TIER_DEATH_PENALTY[kakaoKey]
        };
      }

      var steamRaw = e.steamTier != null ? e.steamTier
        : (explicitProv ? (e.relativeTier != null ? e.relativeTier : e.tier) : null);
      var steamKey = normalizeTierKey(steamRaw);
      if (steamKey !== "unplaced") {
        return {
          tierKey: steamKey,
          tierNum: Number(steamKey),
          label: steamKey + "T (임시·스팀)",
          shortLabel: steamKey + "T*",
          isProvisionalSteam: true,
          isUnplaced: false,
          goal: TIER_GOAL[steamKey],
          allot: TIER_ALLOT[steamKey],
          deathPenalty: TIER_DEATH_PENALTY[steamKey]
        };
      }

      return {
        tierKey: "unplaced",
        tierNum: 7,
        label: "배치전(임시 7T)",
        shortLabel: "배치전",
        isProvisionalSteam: false,
        isUnplaced: true,
        goal: TIER_GOAL.unplaced,
        allot: TIER_ALLOT.unplaced,
        deathPenalty: TIER_DEATH_PENALTY.unplaced
      };
    }

    // steam platform
    var sRaw = e.steamTier != null ? e.steamTier : (e.relativeTier != null ? e.relativeTier : e.tier);
    var sKey = normalizeTierKey(sRaw);
    if (sKey !== "unplaced") {
      return {
        tierKey: sKey,
        tierNum: Number(sKey),
        label: sKey + "T",
        shortLabel: sKey + "T",
        isProvisionalSteam: false,
        isUnplaced: false,
        goal: TIER_GOAL[sKey],
        allot: TIER_ALLOT[sKey],
        deathPenalty: TIER_DEATH_PENALTY[sKey]
      };
    }
    return {
      tierKey: "unplaced",
      tierNum: 7,
      label: "배치전(임시 7T)",
      shortLabel: "배치전",
      isProvisionalSteam: false,
      isUnplaced: true,
      goal: TIER_GOAL.unplaced,
      allot: TIER_ALLOT.unplaced,
      deathPenalty: TIER_DEATH_PENALTY.unplaced
    };
  }

  function computeFormatPlan(totalCount) {
    var n = Math.max(0, Math.floor(Number(totalCount) || 0));
    if (n < 8) {
      return {
        mode: "hold",
        label: "편성 보류 (인원 미달)",
        shortLabel: "최소 8명 필요 (" + (8 - n) + "명 남음)",
        teamCount: 0,
        confirmedCount: 0,
        sixmanCount: 0,
        needMore: 8 - n
      };
    }
    if (n <= 11) {
      return {
        mode: "4v4",
        label: "4:4 (2팀)",
        shortLabel: n > 8 ? ("4:4 2팀 + 식스맨 " + (n - 8) + "명") : "4:4 2팀",
        teamCount: 2,
        confirmedCount: 8,
        sixmanCount: n - 8,
        needMore: 0
      };
    }
    if (n <= 15) {
      return {
        mode: "4v4v4",
        label: "4:4:4 (3팀)",
        shortLabel: n > 12 ? ("4:4:4 3팀 + 식스맨 " + (n - 12) + "명") : "4:4:4 3팀",
        teamCount: 3,
        confirmedCount: 12,
        sixmanCount: n - 12,
        needMore: 0
      };
    }
    var teamCount = Math.min(Math.floor(n / 4), 6);
    var confirmedCount = teamCount * 4;
    var sixmanCount = n - confirmedCount;
    return {
      mode: "large",
      label: "대형전 (" + teamCount + "팀)",
      shortLabel: sixmanCount > 0 ? ("대형전 " + teamCount + "팀 + 식스맨 " + sixmanCount + "명") : ("대형전 " + teamCount + "팀"),
      teamCount: teamCount,
      confirmedCount: confirmedCount,
      sixmanCount: sixmanCount,
      needMore: 0
    };
  }

  function pickCaptain(members, platform) {
    if (!Array.isArray(members) || !members.length) return null;
    var plat = normPlatform(platform);
    var scored = members.map(function (m, idx) {
      var ti = resolvePlatformTier(m, plat);
      var rank = TIER_RANK_ORDER[ti.tierKey] != null ? TIER_RANK_ORDER[ti.tierKey] : 7;
      var officialPriority = (!ti.isProvisionalSteam && !ti.isUnplaced) ? 0 : 1;
      var contrib = Number(m.avgContribution != null ? m.avgContribution : m.avgPersonalScore != null ? m.avgPersonalScore : 0) || 0;
      var signedAt = toMs(m.signedUpAt || m.joinedAt || m.createdAt) || (9999999999999 + idx);
      return { member: m, rank: rank, officialPriority: officialPriority, contrib: contrib, signedAt: signedAt, idx: idx };
    });
    scored.sort(function (a, b) {
      return a.rank - b.rank ||
        a.officialPriority - b.officialPriority ||
        b.contrib - a.contrib ||
        a.signedAt - b.signedAt ||
        a.idx - b.idx;
    });
    return scored[0].member;
  }

  function buildVoiceRoomName(teamIndex, captainName) {
    var em = NUM_EMOJI[teamIndex] || String(teamIndex + 1);
    return "🔫│킬내기 " + em + captainName + "팀";
  }

  function buildTeamPreviewModel(session) {
    if (!session || typeof session !== "object") return null;
    var plat = normPlatform(session.platform);
    var rawTeams = Array.isArray(session.teams) ? session.teams : [];
    var rawEntries = Array.isArray(session.entries) ? session.entries : [];
    var rawSixman = Array.isArray(session.sixman) ? session.sixman
      : Array.isArray(session.waitlist) ? session.waitlist
      : rawEntries.filter(function (p) {
        return /^(sixman|sixman_wait|wait|waiting|sub)$/i.test(String(p.role || p.status || ""));
      });

    var teams = rawTeams.map(function (t, idx) {
      var members = Array.isArray(t.members) ? t.members : Array.isArray(t.players) ? t.players : [];
      var capObj = members.filter(function (m) { return m && m.isCaptain; })[0] || pickCaptain(members, plat);
      var capName = cleanNick(t.captainName || t.captain) || (capObj ? sanitizeDisplayNick(capObj) : ("팀장" + (idx + 1)));
      var teamName = capName + "팀";
      var tierSum = 0;
      var goalSum = 0;
      var normMembers = members.map(function (m) {
        var ti = resolvePlatformTier(m, plat);
        tierSum += ti.tierNum;
        goalSum += ti.goal;
        var nm = sanitizeDisplayNick(m);
        var isCap = !!(m.isCaptain || (capObj && m === capObj) || (nm.toLowerCase() === capName.toLowerCase()));
        return {
          name: nm,
          tierInfo: ti,
          isCaptain: isCap,
          points: m.points != null ? Number(m.points) : null,
          kills: m.kills != null ? Number(m.kills) : null,
          damage: m.damage != null ? Number(m.damage) : null,
          zeroContribDeaths: Number(m.zeroContribDeaths || 0) || 0,
          deathPenaltyPts: m.deathPenaltyPts != null ? Number(m.deathPenaltyPts) : (Number(m.zeroContribDeaths || 0) * ti.deathPenalty),
          timedOutMatches: Number(m.timedOutMatches || 0) || 0
        };
      });
      var goal = t.goalScore != null && isFinite(Number(t.goalScore)) ? Math.round(Number(t.goalScore)) : goalSum;
      var score = t.score != null && isFinite(Number(t.score)) ? Math.round(Number(t.score) * 10) / 10 : null;
      var rate = t.attainmentPct != null && isFinite(Number(t.attainmentPct))
        ? Math.round(Number(t.attainmentPct) * 10) / 10
        : (score != null && goal > 0 ? Math.round((score / goal) * 1000) / 10 : null);
      return {
        index: idx,
        teamNo: idx + 1,
        captainName: capName,
        teamName: teamName,
        voiceRoom: cleanNick(t.voiceRoom) || buildVoiceRoomName(idx, capName),
        tierSum: Math.round(tierSum * 10) / 10,
        goalScore: goal,
        score: score,
        attainmentPct: rate,
        rank: t.rank != null ? Number(t.rank) : null,
        isWinner: t.isWinner === true,
        isLoser: t.isLoser === true || t.penaltyTarget === true,
        members: normMembers
      };
    });

    if (teams.length && teams.some(function (t) { return t.attainmentPct != null; })) {
      var sorted = teams.slice().sort(function (a, b) {
        return (b.attainmentPct != null ? b.attainmentPct : -1) - (a.attainmentPct != null ? a.attainmentPct : -1);
      });
      sorted.forEach(function (t, i) {
        if (t.rank == null) t.rank = i + 1;
      });
      if (!teams.some(function (t) { return t.isWinner; }) && sorted[0]) sorted[0].isWinner = true;
      if (!teams.some(function (t) { return t.isLoser; }) && sorted.length >= 2) sorted[sorted.length - 1].isLoser = true;
    }

    var totalMembers = teams.reduce(function (acc, t) { return acc + t.members.length; }, 0) + rawSixman.length;
    var plan = computeFormatPlan(totalMembers || rawEntries.length);
    var botStatus = String((session.result && session.result.status) || session.botStatus || session.scoreStatus || "pending").toLowerCase();
    var isConfirmed = botStatus === "confirmed" || botStatus === "final" || botStatus === "finalized" || botStatus === "bot_confirmed";
    var loserTeam = teams.filter(function (t) { return t.isLoser; })[0] || (teams.length >= 2 ? teams[teams.length - 1] : null);
    var penaltyText = (session.result && session.result.penaltyText) || session.penaltyText || "진 팀 벌칙 수행 (비금전 · 벌칙만 진행)";
    var mvp = (session.result && session.result.mvp) || session.mvp || null;

    return {
      sessionId: session.id,
      slot: session.slot || "today",
      title: session.title || "GmI 무인 킬내기",
      platform: plat,
      formatLabel: session.formatLabel || plan.label,
      teamCount: teams.length || plan.teamCount,
      teams: teams,
      sixman: rawSixman.map(function (p, i) {
        return {
          order: i + 1,
          name: sanitizeDisplayNick(p),
          tierInfo: resolvePlatformTier(p, plat)
        };
      }),
      isConfirmed: isConfirmed,
      botStatusLabel: isConfirmed ? "🟢 봇 확정 (자동 덮어쓰기 완료)" : "🟡 잠정 (봇 자동 확정 대기)",
      loserTeam: loserTeam,
      penaltyText: penaltyText,
      mvp: mvp,
      hasTimedOutMatch: !!(session.result && session.result.hasTimedOutMatch) || teams.some(function (t) {
        return t.members.some(function (m) { return m.timedOutMatches > 0; });
      })
    };
  }

  function normalizeSessionItem(raw, fallbackSlot) {
    if (!raw || typeof raw !== "object") return null;
    var entries = Array.isArray(raw.entries) ? raw.entries
      : Array.isArray(raw.participants) ? raw.participants : [];
    var confirmedEntries = entries.filter(function (p) {
      return !/^(sixman|sixman_wait|wait|waiting|sub)$/i.test(String(p.role || p.status || "confirmed"));
    });
    var sixmanEntries = Array.isArray(raw.sixman) ? raw.sixman
      : Array.isArray(raw.waitlist) ? raw.waitlist
      : entries.filter(function (p) {
        return /^(sixman|sixman_wait|wait|waiting|sub)$/i.test(String(p.role || p.status || ""));
      });
    var slot = String(raw.slot || raw.day || fallbackSlot || "today").toLowerCase();
    if (slot === "오늘") slot = "today";
    if (slot === "내일") slot = "tomorrow";
    var startAt = toMs(raw.startAt || raw.start);
    var endAt = toMs(raw.endAt || raw.end);
    var queueCloseAt = toMs(raw.queueCloseAt || raw.queueCutoffAt) || endAt;
    var signupCloseAt = computeSignupDeadline(raw);

    return {
      id: raw.id || raw.sessionId || ("sess-" + slot),
      slot: slot === "tomorrow" ? "tomorrow" : "today",
      title: raw.title || raw.name || (slot === "tomorrow" ? "내일 무인 킬내기" : "오늘 무인 킬내기"),
      platform: normPlatform(raw.platform || raw.shard || "steam"),
      status: String(raw.status || "open").toLowerCase(),
      startAt: startAt,
      endAt: endAt,
      queueCloseAt: queueCloseAt,
      signupCloseAt: signupCloseAt,
      entries: entries,
      confirmedEntries: confirmedEntries,
      sixman: sixmanEntries,
      teams: Array.isArray(raw.teams) ? raw.teams : [],
      result: raw.result || null,
      botStatus: raw.botStatus || raw.scoreStatus || (raw.result && raw.result.status) || "pending",
      penaltyText: raw.penaltyText || (raw.result && raw.result.penaltyText) || "",
      mvp: raw.mvp || (raw.result && raw.result.mvp) || null,
      me: raw.me || raw.mySignup || null,
      counts: raw.counts || null
    };
  }

  function normalizeSessionsPayload(raw) {
    if (!raw || typeof raw !== "object") return { list: [], today: null, tomorrow: null, serverNow: null };
    var serverNow = toMs(raw.serverNow);
    var list = [];
    if (Array.isArray(raw.sessions)) {
      list = raw.sessions.map(function (s, idx) {
        return normalizeSessionItem(s, idx === 0 ? "today" : "tomorrow");
      }).filter(Boolean);
    } else if (Array.isArray(raw.items)) {
      list = raw.items.map(function (s, idx) {
        return normalizeSessionItem(s, idx === 0 ? "today" : "tomorrow");
      }).filter(Boolean);
    } else if (raw.today || raw.tomorrow) {
      if (raw.today) list.push(normalizeSessionItem(raw.today, "today"));
      if (raw.tomorrow) list.push(normalizeSessionItem(raw.tomorrow, "tomorrow"));
      list = list.filter(Boolean);
    } else if (raw.session) {
      var one = normalizeSessionItem(raw.session, "today");
      if (one) list.push(one);
    }
    var today = list.filter(function (s) { return s.slot === "today"; })[0] || list[0] || null;
    var tomorrow = list.filter(function (s) { return s.slot === "tomorrow"; })[0] || list[1] || null;
    return { list: list, today: today, tomorrow: tomorrow, serverNow: serverNow };
  }

  function normalizeAccountsPayload(raw) {
    var out = { steamNick: "", kakaoNick: "" };
    if (!raw || typeof raw !== "object") return out;
    var src = raw.accounts && typeof raw.accounts === "object" && !Array.isArray(raw.accounts)
      ? raw.accounts : raw;
    out.steamNick = cleanNick(
      src.steamNick || src.steam_nick || src.steamIgn || src.steam_ign ||
      (typeof src.steam === "string" ? src.steam : (src.steam && (src.steam.nick || src.steam.ign))) ||
      (raw.member && raw.member.ign)
    );
    out.kakaoNick = cleanNick(
      src.kakaoNick || src.kakao_nick || src.kakaoIgn || src.kakao_ign ||
      (typeof src.kakao === "string" ? src.kakao : (src.kakao && (src.kakao.nick || src.kakao.ign)))
    );
    if (Array.isArray(raw.accounts)) {
      raw.accounts.forEach(function (a) {
        if (!a || typeof a !== "object") return;
        var p = normPlatform(a.platform);
        var n = cleanNick(a.nick || a.ign || a.pubgName);
        if (p === "steam" && n) out.steamNick = n;
        if (p === "kakao" && n) out.kakaoNick = n;
      });
    }
    return out;
  }

  /* ── 브라우저 컨트롤러 ── */
  function createController(win, doc) {
    var KR = win.KR;
    if (!KR || !doc) return null;

    var $ = function (id) { return doc.getElementById(id); };

    function ensureMount(id, anchorEl, mode) {
      var existing = $(id);
      if (existing) return existing;
      if (!doc.createElement || !anchorEl) return null;
      var el = doc.createElement("div");
      el.id = id;
      if (mode === "append") {
        anchorEl.appendChild(el);
      } else if (anchorEl.parentNode) {
        anchorEl.parentNode.insertBefore(el, mode === "after" ? anchorEl.nextSibling : anchorEl);
      }
      return el;
    }

    function ensureAllMounts() {
      var heroCard = $("heroCard");
      if (heroCard) {
        ensureMount("unmannedSessionsMount", heroCard, "before");
        ensureMount("dualAccountMount", heroCard, "before");
      }
      var myTierBody = $("myTierBody");
      if (myTierBody) ensureMount("myTierPlatformMount", myTierBody, "before");
      var dashRightGrid = doc.querySelector ? doc.querySelector(".dash-right-grid") : null;
      if (dashRightGrid) ensureMount("teamPreviewMount", dashRightGrid, "before");
      var homeSeasonToggle = $("homeTierSeasonToggle");
      if (homeSeasonToggle) ensureMount("homePlatformTabsMount", homeSeasonToggle, "before");
      var fullFilters = $("fullTierFilters");
      if (fullFilters) ensureMount("fullPlatformTabsMount", fullFilters, "before");
      var linkCard = $("linkCard");
      if (linkCard) ensureMount("accountDualMount", linkCard, "before");
      if (doc.body) ensureMount("quickNickModalMount", doc.body, "append");
    }

    function applyUnmannedChrome() {
      if (doc.body && doc.body.classList && typeof doc.body.classList.add === "function") {
        doc.body.classList.add("ud-active");
      }
      ["tab-prizes", "tab-gifticons", "tab-coins", "mnav-prizes"].forEach(function (id) {
        var el = $(id);
        if (el) el.hidden = true;
      });
    }

    function syncLegacyHeroVisibility() {
      var hasSessions = state.sessions && state.sessions.length > 0;
      if (doc.body && doc.body.classList && typeof doc.body.classList.toggle === "function") {
        doc.body.classList.toggle("ud-has-sessions", hasSessions);
      }
      var hero = $("heroCard");
      if (hero) hero.hidden = hasSessions;
    }

    ensureAllMounts();
    applyUnmannedChrome();

    var state = {
      sessions: [],
      serverSkew: 0,
      accounts: { steamNick: "", kakaoNick: "" },
      accountsLoaded: false,
      busySessionId: null,
      toast: { text: "", ok: true },
      myTierPlatform: "steam",
      homeTierPlatform: "steam",
      fullTierPlatform: "steam",
      steamTiers: [],
      steamTiersLoaded: false,
      kakaoTiers: [],
      kakaoTiersLoaded: false,
      kakaoHomeFilter: "all",
      kakaoHomeQuery: "",
      kakaoFullFilter: "all",
      kakaoFullQuery: "",
      previewSlot: "today",
      modal: { open: false, sessionId: null, slot: "today", platform: "kakao", busy: false, err: "" },
      acctMsg: { steam: "", kakao: "", steamOk: false, kakaoOk: false }
    };

    function pubGet(path) {
      var ctl = typeof win.AbortController === "function" ? new win.AbortController() : null;
      var opt = { method: "GET", cache: "no-store" };
      if (ctl) opt.signal = ctl.signal;
      var timer = null;
      var late = new Promise(function (ok) {
        timer = win.setTimeout(function () { if (ctl) ctl.abort(); ok(null); }, 8000);
      });
      var req = win.fetch(KR.API + path, opt).then(function (r) {
        return r.ok ? r.json().catch(function () { return null; }) : null;
      }, function () { return null; });
      return Promise.race([req, late]).then(function (v) { win.clearTimeout(timer); return v; });
    }

    function myNickForPlatform(plat) {
      return normPlatform(plat) === "kakao" ? state.accounts.kakaoNick : state.accounts.steamNick;
    }

    function isJoinedSession(sess) {
      if (!sess) return null;
      if (sess.me && typeof sess.me === "object") {
        if (sess.me.signedUp === false || sess.me.joined === false) return null;
        if (sess.me.signedUp || sess.me.joined || sess.me.role || sess.me.status) return sess.me;
      }
      var myNick = myNickForPlatform(sess.platform).toLowerCase();
      var list = sess.entries || [];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (!p) continue;
        if (p.isMe) return p;
        var pn = cleanNick(p.pubgName || p.ign || p.kakaoNick || p.steamNick).toLowerCase();
        if (myNick && pn && pn === myNick) return p;
      }
      return null;
    }

    function renderSessions() {
      syncLegacyHeroVisibility();
      var mount = $("unmannedSessionsMount");
      if (!mount) return;
      if (!state.sessions.length) {
        mount.innerHTML = "";
        return;
      }
      var nowMs = Date.now() + state.serverSkew;
      var cardsHtml = state.sessions.map(function (s) {
        var plat = normPlatform(s.platform);
        var isTmrw = s.slot === "tomorrow";
        var dayLbl = isTmrw ? "내일 회차" : "오늘 회차";
        var joinBtnText = isTmrw ? "내일 참가" : "오늘 참가";
        var dl = s.signupCloseAt;
        var remain = dl != null ? (dl - nowMs) : null;
        var isClosed = (s.status === "closed" || s.status === "cancelled" || s.status === "finished" || s.status === "ended") || (remain != null && remain <= 0);
        var isUrgent = !isClosed && remain != null && remain <= 30 * 60 * 1000;
        var cdCls = isClosed ? "closed" : (isUrgent ? "urgent" : "");
        var cdText = isClosed ? "신청 마감" : (remain != null ? ("30분 전 마감 " + formatCountdown(remain)) : "모집 중");

        var mine = isJoinedSession(s);
        var isBusy = state.busySessionId === s.id;
        var totalCnt = (s.confirmedEntries ? s.confirmedEntries.length : 0) + (s.sixman ? s.sixman.length : 0);
        var plan = computeFormatPlan(totalCnt);
        var myRole = mine ? String(mine.role || mine.status || "confirmed").toLowerCase() : "";
        var isMineWait = /^(sixman|sixman_wait|wait|waiting|sub)$/.test(myRole);

        var actHtml = "";
        if (!KR.token()) {
          actHtml = '<button type="button" class="btn main" data-act="login">디스코드 로그인 후 ' + esc(joinBtnText) + "</button>";
        } else if (mine) {
          actHtml = '<span class="ud-joined-pill' + (isMineWait ? " wait" : "") + '">' +
            (isMineWait ? "🟡 식스맨 대기 중" : "✅ 참가 확정") + "</span>" +
            '<button type="button" class="btn danger" data-ud-act="cancel" data-ud-sid="' + esc(s.id) + '" data-ud-slot="' + esc(s.slot) + '" data-ud-plat="' + esc(plat) + '"' + (isBusy ? " disabled" : "") + ">취소</button>";
        } else if (isClosed) {
          actHtml = '<button type="button" class="btn line" disabled>신청 마감</button>';
        } else {
          actHtml = '<button type="button" class="btn lime" data-ud-act="join" data-ud-sid="' + esc(s.id) + '" data-ud-slot="' + esc(s.slot) + '" data-ud-plat="' + esc(plat) + '"' + (isBusy ? " disabled" : "") + ">" + esc(joinBtnText) + "</button>";
        }

        var confList = s.confirmedEntries || [];
        var sixList = s.sixman || [];
        var renderChip = function (p, isWait) {
          var nm = sanitizeDisplayNick(p);
          var ti = resolvePlatformTier(p, plat);
          var meCls = p.isMe ? " me" : "";
          var provTag = ti.isProvisionalSteam
            ? '<span class="ud-prov-steam">임시·스팀</span>'
            : "";
          return '<span class="ud-chip' + meCls + (isWait ? " wait" : "") + '">' +
            esc(nm) + ' · <span class="ut">' + esc(ti.shortLabel) + "</span>" + provTag + "</span>";
        };

        var rosterHtml = '<div class="ud-roster-box">' +
          '<div class="ud-roster-lbl"><span>확정 명단 ' + confList.length + "명 · 식스맨 " + sixList.length + "명</span><span>" + esc(plan.shortLabel) + "</span></div>" +
          '<div class="ud-roster-chips">' +
            (confList.length ? confList.slice(0, 16).map(function (p) { return renderChip(p, false); }).join("") : '<span class="muted" style="font-size:12px;">첫 번째 참가자가 되어 보세요</span>') +
            sixList.slice(0, 6).map(function (p) { return renderChip(p, true); }).join("") +
          "</div></div>";

        var timeLine = fmtKstDateTime(s.startAt) + " 시작" +
          (s.queueCloseAt ? (" · 큐 마감 " + fmtKstHM(s.queueCloseAt)) : "") +
          (s.endAt && s.endAt !== s.queueCloseAt ? (" · 종료 " + fmtKstHM(s.endAt)) : "") +
          (dl ? (" · 신청 마감 " + fmtKstHM(dl)) : "");

        return '<div class="ud-sess' + (mine ? " joined" : "") + (isClosed ? " closed" : "") + '" data-ud-sess="' + esc(s.id) + '">' +
          '<div class="ud-sess-top">' +
            '<div class="ud-sess-left">' +
              '<span class="ud-day-tag' + (isTmrw ? " tmrw" : "") + '">' + esc(dayLbl) + "</span>" +
              platformBadgeHtml(plat, false) +
            "</div>" +
            '<span class="ud-cd ' + cdCls + '" data-ud-cd="' + esc(s.id) + '"><span class="num">' + esc(cdText) + "</span></span>" +
          "</div>" +
          '<div class="ud-sess-title">' + esc(s.title) + "</div>" +
          '<div class="ud-sess-meta"><span>⏰ ' + esc(timeLine) + "</span></div>" +
          '<div class="ud-sess-acts">' + actHtml + "</div>" +
          rosterHtml +
        "</div>";
      }).join("");

      var toastHtml = state.toast.text
        ? '<p class="msg' + (state.toast.ok ? " ok" : "") + '" id="udSessionMsg" role="status">' + esc(state.toast.text) + "</p>"
        : '<p class="msg" id="udSessionMsg" role="status" hidden></p>';

      mount.innerHTML =
        '<article class="card ud-card" id="unmannedSessionsCard" aria-labelledby="udSessionsHeading">' +
          '<div class="ud-head">' +
            '<div class="ud-head-top">' +
              '<span class="ud-sync-pill">⚡ 디코 #킬내기-모집 동일 명단 · 실시간 동기화</span>' +
              '<span class="ud-zero-prize" style="background:var(--band-cell);color:var(--band-label);border-color:var(--band-line);">벌칙 전용 · 비금전</span>' +
            "</div>" +
            '<h2 class="ud-head-title" id="udSessionsHeading">1버튼 무인 킬내기 참가</h2>' +
            '<p class="ud-head-sub">버튼 한 번으로 신청·취소 · 시작 30분 전 마감 및 자동 팀 편성</p>' +
          "</div>" +
          '<div class="ud-body">' +
            '<div class="ud-sessions">' + cardsHtml + "</div>" +
            toastHtml +
          "</div>" +
        "</article>";
    }

    function tickSessionCountdowns() {
      if (!state.sessions.length) return;
      var nowMs = Date.now() + state.serverSkew;
      var cdEls = doc.querySelectorAll ? doc.querySelectorAll("[data-ud-cd]") : [];
      var byId = {};
      for (var i = 0; i < cdEls.length; i++) {
        var sidAttr = cdEls[i] && typeof cdEls[i].getAttribute === "function" ? cdEls[i].getAttribute("data-ud-cd") : null;
        if (sidAttr != null) byId[String(sidAttr)] = cdEls[i];
      }
      state.sessions.forEach(function (s) {
        var el = byId[String(s.id)] || null;
        if (!el || s.signupCloseAt == null) return;
        var remain = s.signupCloseAt - nowMs;
        var isClosed = (s.status === "closed" || s.status === "cancelled" || s.status === "finished" || s.status === "ended") || remain <= 0;
        var isUrgent = !isClosed && remain <= 30 * 60 * 1000;
        el.className = "ud-cd " + (isClosed ? "closed" : (isUrgent ? "urgent" : ""));
        el.innerHTML = '<span class="num">' + esc(isClosed ? "신청 마감" : ("30분 전 마감 " + formatCountdown(remain))) + "</span>";
      });
    }

    function buildDualAccountMarkup(scope) {
      var steam = state.accounts.steamNick;
      var kakao = state.accounts.kakaoNick;
      var inAcct = scope === "account";
      var loggedIn = !!KR.token();

      var steamSlot =
        '<div class="ud-acct-slot' + (steam ? " linked" : "") + '">' +
          '<div class="ud-acct-head">' +
            '<span>' + platformBadgeHtml("steam", true) + ' <b>스팀 배그 닉네임</b> <small class="muted">(1개)</small></span>' +
            '<span class="ud-acct-state' + (steam ? " ok" : "") + '">' + (steam ? "✅ 등록됨" : "미등록") + "</span>" +
          "</div>" +
          (steam ? '<div class="ud-acct-val" data-ud-val="steam">' + esc(steam) + "</div>" : "") +
          '<div class="ud-acct-row">' +
            '<input type="text" class="input" id="udSteamInput-' + scope + '" data-ud-input="steam" data-ud-scope="' + scope + '" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(steam) + '" placeholder="예: GmI_Muri" aria-label="스팀 배그 닉네임">' +
            '<button type="button" class="btn main" data-ud-save-acct="steam" data-ud-scope="' + scope + '"' + (loggedIn ? "" : " disabled") + ">" + (steam ? "수정" : "저장") + "</button>" +
          "</div>" +
          (state.acctMsg.steam ? '<p class="msg' + (state.acctMsg.steamOk ? " ok" : "") + '" style="margin-top:5px;">' + esc(state.acctMsg.steam) + "</p>" : "") +
        "</div>";

      var kakaoSlot =
        '<div class="ud-acct-slot' + (kakao ? " linked" : "") + '">' +
          '<div class="ud-acct-head">' +
            '<span>' + platformBadgeHtml("kakao", true) + ' <b>카카오 배그 닉네임</b> <small class="muted">(1개 · 선택)</small></span>' +
            '<span class="ud-acct-state' + (kakao ? " ok" : "") + '">' + (kakao ? "✅ 등록됨" : "선택 · 미등록") + "</span>" +
          "</div>" +
          (kakao ? '<div class="ud-acct-val" data-ud-val="kakao">' + esc(kakao) + "</div>" : "") +
          '<div class="ud-acct-row">' +
            '<input type="text" class="input" id="udKakaoInput-' + scope + '" data-ud-input="kakao" data-ud-scope="' + scope + '" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(kakao) + '" placeholder="예: GmI_academyMRI" aria-label="카카오 배그 닉네임">' +
            '<button type="button" class="btn main" data-ud-save-acct="kakao" data-ud-scope="' + scope + '"' + (loggedIn ? "" : " disabled") + ">" + (kakao ? "수정" : "저장") + "</button>" +
          "</div>" +
          '<p class="ud-acct-help">예시: <b>GmI_academyMRI</b> · 카카오 회차 참가 시 사용해요. 스팀 닉과 완전히 따로 저장돼요.</p>' +
          (state.acctMsg.kakao ? '<p class="msg' + (state.acctMsg.kakaoOk ? " ok" : "") + '" style="margin-top:5px;">' + esc(state.acctMsg.kakao) + "</p>" : "") +
        "</div>";

      return '<section class="card" id="dualAccountCard-' + scope + '" aria-labelledby="udDualHeading-' + scope + '">' +
        '<div class="card-h-row">' +
          '<h2 class="card-h" id="udDualHeading-' + scope + '">내 배그 듀얼 계정 (스팀 · 카카오)</h2>' +
          (!loggedIn ? '<button type="button" class="btn main sm" data-act="login">로그인</button>' : '<span class="tag paid">원클릭 연동</span>') +
        "</div>" +
        '<p class="card-sub" style="margin-bottom:6px;">스팀 닉 1개 + 카카오 닉 1개를 각각 한 번만 등록하면 회차에 맞춰 바로 참가돼요</p>' +
        '<div class="ud-dual-grid' + (inAcct ? " in-account" : "") + '">' + steamSlot + kakaoSlot + "</div>" +
      "</section>";
    }

    function renderDualAccounts() {
      var homeMount = $("dualAccountMount");
      if (homeMount) homeMount.innerHTML = buildDualAccountMarkup("home");
      var acctMount = $("accountDualMount");
      if (acctMount) acctMount.innerHTML = buildDualAccountMarkup("account");
    }

    function renderPlatformTabsBar(scope, activePlat) {
      var kProvCnt = state.kakaoTiers.filter(function (r) {
        return resolvePlatformTier(r, "kakao").isProvisionalSteam;
      }).length;
      return '<div class="ud-ptabs" role="group" aria-label="플랫폼 티어 선택">' +
        '<button type="button" class="ud-ptab" data-ud-ptab="' + scope + '" data-ud-plat="steam" aria-pressed="' + String(activePlat === "steam") + '">' +
          platformBadgeHtml("steam", true) + '<span>스팀 티어</span></button>' +
        '<button type="button" class="ud-ptab" data-ud-ptab="' + scope + '" data-ud-plat="kakao" aria-pressed="' + String(activePlat === "kakao") + '">' +
          platformBadgeHtml("kakao", true) + '<span>카배 티어</span>' +
          (kProvCnt > 0 ? '<span class="cnt">임시 ' + kProvCnt + "</span>" : "") +
        "</button>" +
      "</div>";
    }

    function renderMyPlatformTier() {
      var mount = $("myTierPlatformMount");
      var steamBody = $("myTierBody");
      if (!mount) return;
      var active = state.myTierPlatform;
      var html = renderPlatformTabsBar("my", active);

      if (active === "steam") {
        var sNickOwn = state.accounts.steamNick;
        var sLow = (sNickOwn || "").toLowerCase();
        var sRow = sLow ? state.steamTiers.filter(function (r) {
          var sn = cleanNick(r.steamNick || r.ign).toLowerCase();
          return sn && sn === sLow;
        })[0] || null : null;

        if (!sRow) {
          mount.innerHTML = html;
          if (steamBody) steamBody.hidden = false;
          return;
        }

        if (steamBody) steamBody.hidden = true;
        var sTi = resolvePlatformTier(sRow, "steam");
        var sGames = sRow.games != null ? Number(sRow.games) : 0;
        var sKpg = sRow.killsPerGame != null ? Number(sRow.killsPerGame).toFixed(2) : "—";
        var sDmg = sRow.avgDmg != null ? Math.round(Number(sRow.avgDmg)) : (sRow.damagePerGame != null ? Math.round(Number(sRow.damagePerGame)) : "—");
        var sTierTitle = sTi.isUnplaced ? sTi.label : (sTi.tierKey + "T" + (TIER_KO[sTi.tierKey] ? (" " + TIER_KO[sTi.tierKey]) : ""));
        var sNote = sTi.isUnplaced
          ? "스팀 공식 기록이 없어 배치전(임시 7T)으로 배정돼요 · 첫 완주 후 1~9T 산정"
          : ("스팀 공식 시즌 기록 " + sGames + "판 기준 독립 티어" + (sRow.rank ? (" · 클랜 내 " + sRow.rank + "위") : "") + " (카배 기록 미혼합)");

        html +=
          '<div class="my-tier-wrap">' +
            '<div class="emblem-box' + (sTi.isUnplaced ? " ghost" : "") + '"><span class="emblem-fb">' + esc(sTi.isUnplaced ? "배치" : (sTi.tierKey + "T")) + "</span></div>" +
            '<div class="my-tier-info">' +
              '<div class="my-tier-title">' +
                '<b>' + esc(sanitizeDisplayNick(sRow)) + "</b>" +
                '<span class="tier-badge' + (!sTi.isUnplaced ? (" t" + Math.round(sTi.tierNum)) : " first") + '">' + esc(sTierTitle) + "</span>" +
              "</div>" +
              '<p class="muted" style="margin-top:3px;">' + esc(sNote) + "</p>" +
              '<div class="quota-pill" style="font-size:12px;">🎯 할당 ' + sTi.allot + "점 · 목표 " + sTi.goal + "점 · 기여0 사망 " + sTi.deathPenalty + "점</div>" +
            "</div>" +
          "</div>" +
          '<div class="my-stats">' +
            '<div class="mstat"><small>공식 시즌 판</small><b>' + esc(sGames + "판") + "</b></div>" +
            '<div class="mstat"><small>평균 킬</small><b>' + esc(sKpg) + "</b></div>" +
            '<div class="mstat"><small>평균 딜</small><b>' + esc(String(sDmg)) + "</b></div>" +
            '<div class="mstat"><small>기여0 사망</small><b>' + esc(sTi.deathPenalty + "점") + "</b></div>" +
          "</div>";
        mount.innerHTML = html;
        return;
      }

      if (steamBody) steamBody.hidden = true;
      var kNick = state.accounts.kakaoNick;
      var sNick = state.accounts.steamNick;
      var lookupNick = (kNick || sNick || "").toLowerCase();
      var row = state.kakaoTiers.filter(function (r) {
        var kn = cleanNick(r.kakaoNick || r.ign).toLowerCase();
        var sn = cleanNick(r.steamNick).toLowerCase();
        return lookupNick && (kn === lookupNick || sn === lookupNick);
      })[0] || null;
      var ti = resolvePlatformTier(row || {}, "kakao");
      var kGames = row && row.kakaoGames != null ? Number(row.kakaoGames) : (row && row.games != null && !ti.isProvisionalSteam ? Number(row.games) : 0);

      var noteTxt = ti.isProvisionalSteam
        ? "카배 공식 기록이 아직 없어 스팀 티어(" + ti.tierKey + "T)로 임시 배치됐어요 · 카배 1회 🟢확정 완주 시 카배 전용 티어 산정 시작"
        : ti.isUnplaced
          ? "스팀·카배 기록이 모두 없어 배치전(임시 7T)으로 배정돼요 · 첫 완주 후 1~9T 산정"
          : "카배 공식 시즌 기록 " + kGames + "판 기준 독립 티어예요 (스팀 기록 미혼합)";

      html +=
        '<div class="ud-kakao-note"><b>스팀 · 카배 티어 완전 분리</b> · 두 플랫폼의 킬·딜 기록은 절대 섞이지 않아요.</div>' +
        '<div class="my-tier-wrap">' +
          '<div class="emblem-box' + (ti.isUnplaced ? " ghost" : "") + '"><span class="emblem-fb">' + esc(ti.isUnplaced ? "배치" : (ti.tierKey + "T")) + "</span></div>" +
          '<div class="my-tier-info">' +
            '<div class="my-tier-title">' +
              '<b>' + esc(kNick || sNick || "카카오 닉 미등록") + "</b>" +
              '<span class="tier-badge' + (!ti.isUnplaced ? (" t" + Math.round(ti.tierNum)) : " first") + '">' + esc(ti.label) + "</span>" +
              (ti.isProvisionalSteam ? '<span class="ud-prov-steam">임시 배치(스팀 티어)</span>' : "") +
            "</div>" +
            '<p class="muted" style="margin-top:3px;">' + esc(noteTxt) + "</p>" +
            '<div class="quota-pill" style="font-size:12px;">🎯 할당 ' + ti.allot + "점 · 목표 " + ti.goal + "점 · 기여0 사망 " + ti.deathPenalty + "점</div>" +
          "</div>" +
        "</div>";
      mount.innerHTML = html;
    }

    function buildKakaoTierRows(scope, activeFilter, query) {
      var q = String(query || "").trim().toLowerCase();
      var rows = state.kakaoTiers.filter(function (r) {
        var ti = resolvePlatformTier(r, "kakao");
        if (activeFilter === "prov" && !ti.isProvisionalSteam) return false;
        if (activeFilter === "unplaced" && !ti.isUnplaced) return false;
        if (activeFilter !== "all" && activeFilter !== "prov" && activeFilter !== "unplaced" && ti.tierKey !== String(activeFilter)) return false;
        var hay = [r.discordName, r.kakaoNick, r.steamNick, r.ign].join(" ").toLowerCase();
        if (q && hay.indexOf(q) < 0) return false;
        return true;
      });

      var myKLow = (state.accounts.kakaoNick || "").toLowerCase();
      var mySLow = (state.accounts.steamNick || "").toLowerCase();
      var isFull = scope === "full";
      var bodyRows = rows.length ? rows.map(function (r) {
        var ti = resolvePlatformTier(r, "kakao");
        var nm = sanitizeDisplayNick(r);
        var kNick = cleanNick(r.kakaoNick || r.ign);
        var sNick = cleanNick(r.steamNick);
        var isMe = !!(
          (myKLow && kNick && kNick.toLowerCase() === myKLow) ||
          (mySLow && sNick && sNick.toLowerCase() === mySLow)
        );
        var kGames = r.kakaoGames != null ? Number(r.kakaoGames) : (ti.isProvisionalSteam ? 0 : (r.games != null ? Number(r.games) : 0));
        var subNick = kNick && kNick.toLowerCase() !== nm.toLowerCase() ? ('<span class="ud-subnick">' + esc(kNick) + "</span>") : "";
        var badge = ti.isProvisionalSteam
          ? '<span class="ud-prov-steam">임시 배치(스팀 티어)</span>'
          : "";
        return '<tr' + (isMe ? ' class="is-me"' : "") + '>' +
          '<td><span class="tcell"><span class="tier-badge' + (!ti.isUnplaced ? (" t" + Math.round(ti.tierNum)) : " first") + '">' + esc(ti.label) + "</span></span></td>" +
          '<td><b>' + esc(nm) + "</b>" + subNick + (isMe ? '<span class="me-tag">나</span>' : "") + badge + "</td>" +
          '<td class="num-col">' + (kGames > 0 ? (kGames + "판") : "0판") + "</td>" +
          (isFull ? '<td class="num-col">' + (r.killsPerGame != null && kGames > 0 ? Number(r.killsPerGame).toFixed(2) : "—") + '</td><td class="num-col">' + (r.avgDmg != null && kGames > 0 ? Math.round(Number(r.avgDmg)) : "—") + "</td>" : "") +
        "</tr>";
      }).join("") : '<tr><td colspan="' + (isFull ? 5 : 3) + '" class="muted" style="text-align:center;padding:18px;">조건에 맞는 카배 티어 데이터가 없어요</td></tr>';

      return { bodyRows: bodyRows, count: rows.length };
    }

    function buildKakaoTierTable(scope, activeFilter, query) {
      var counts = { all: state.kakaoTiers.length, prov: 0, unplaced: 0 };
      state.kakaoTiers.forEach(function (r) {
        var ti = resolvePlatformTier(r, "kakao");
        if (ti.isProvisionalSteam) counts.prov++;
        if (ti.isUnplaced) counts.unplaced++;
        else counts[ti.tierKey] = (counts[ti.tierKey] || 0) + 1;
      });

      var pills = [
        '<button type="button" class="tier-pill" data-ud-kfilter="' + scope + '" data-ud-kval="all" aria-pressed="' + String(activeFilter === "all") + '">전체 ' + counts.all + "</button>",
        '<button type="button" class="tier-pill" data-ud-kfilter="' + scope + '" data-ud-kval="prov" aria-pressed="' + String(activeFilter === "prov") + '">임시 배치(스팀 티어) ' + counts.prov + "</button>"
      ];
      ["1", "1.5", "2", "3", "4", "5", "6", "7", "8", "9"].forEach(function (tk) {
        if (counts[tk]) {
          pills.push('<button type="button" class="tier-pill" data-ud-kfilter="' + scope + '" data-ud-kval="' + tk + '" aria-pressed="' + String(activeFilter === tk) + '">' + tk + "T " + counts[tk] + "</button>");
        }
      });
      if (counts.unplaced) {
        pills.push('<button type="button" class="tier-pill" data-ud-kfilter="' + scope + '" data-ud-kval="unplaced" aria-pressed="' + String(activeFilter === "unplaced") + '">배치전 ' + counts.unplaced + "</button>");
      }

      var isFull = scope === "full";
      var res = buildKakaoTierRows(scope, activeFilter, query);

      return '<div class="ud-kakao-panel" id="udKakaoPanel-' + scope + '">' +
        '<div class="ud-kakao-note"><b>카배 전용 티어 (스팀 기록 미혼합)</b> · 카배 공식 기록이 없는 클랜원은 스팀 티어 기준 <b>임시 배치(스팀 티어)</b>로 표시되며, 카배 1회 🟢확정 완주 시 카배 전용 티어로 자동 전환돼요.</div>' +
        '<div class="tier-pills" id="udKakaoPills-' + scope + '" role="group" aria-label="카배 티어 필터">' + pills.join("") + "</div>" +
        '<div class="search-row">' +
          '<input type="search" class="input" id="udKakaoSearch-' + scope + '" data-ud-ksearch="' + scope + '" maxlength="40" autocomplete="off" spellcheck="false" value="' + esc(query) + '" placeholder="카배 클랜원 닉네임 검색" aria-label="카배 클랜원 닉네임 검색">' +
          '<span class="search-cnt" id="udKakaoCount-' + scope + '">' + res.count + "명</span>" +
        "</div>" +
        '<div class="tbl-wrap' + (isFull ? " tall" : "") + '">' +
          '<table class="roster-tbl">' +
            '<thead><tr><th scope="col">카배 티어</th><th scope="col">닉네임</th><th scope="col" class="num-col">카배 판</th>' +
              (isFull ? '<th scope="col" class="num-col">평킬</th><th scope="col" class="num-col">평딜</th>' : "") +
            "</tr></thead>" +
            '<tbody id="udKakaoTbody-' + scope + '">' + res.bodyRows + "</tbody>" +
          "</table>" +
        "</div>" +
      "</div>";
    }

    function updateKakaoTierResults(scope) {
      var isHome = scope === "home";
      var tbody = $("udKakaoTbody-" + scope);
      var cntEl = $("udKakaoCount-" + scope);
      if (!tbody) {
        renderClanPlatformTiers(scope);
        return;
      }
      var res = buildKakaoTierRows(
        scope,
        isHome ? state.kakaoHomeFilter : state.kakaoFullFilter,
        isHome ? state.kakaoHomeQuery : state.kakaoFullQuery
      );
      tbody.innerHTML = res.bodyRows;
      if (cntEl) cntEl.textContent = res.count + "명";
    }

    function toggleSteamTierEls(scope, hideSteam) {
      var ids = scope === "home"
        ? ["homeTierSeasonToggle", "homeTierSwitches", "homeCutInfo", "homeTierFilters"]
        : ["fullTierFilters"];
      ids.forEach(function (id) {
        var el = $(id);
        if (!el) return;
        if (id === "homeCutInfo") {
          el.hidden = hideSteam || !String(el.innerHTML || "").trim();
          return;
        }
        el.hidden = hideSteam;
      });
      var searchEl = $(scope === "home" ? "homeTierSearch" : "fullTierSearch");
      if (searchEl && searchEl.parentElement) searchEl.parentElement.hidden = hideSteam;
      var bodyEl = $(scope === "home" ? "homeTierBody" : "fullTierBody");
      if (bodyEl && bodyEl.parentElement && bodyEl.parentElement.parentElement) {
        bodyEl.parentElement.parentElement.hidden = hideSteam;
      }
    }

    function renderClanPlatformTiers(scope) {
      var isHome = scope === "home";
      var mount = $(isHome ? "homePlatformTabsMount" : "fullPlatformTabsMount");
      if (!mount) return;
      var active = isHome ? state.homeTierPlatform : state.fullTierPlatform;
      var html = renderPlatformTabsBar(scope, active);
      if (active === "kakao") {
        toggleSteamTierEls(scope, true);
        html += buildKakaoTierTable(
          scope,
          isHome ? state.kakaoHomeFilter : state.kakaoFullFilter,
          isHome ? state.kakaoHomeQuery : state.kakaoFullQuery
        );
      } else {
        toggleSteamTierEls(scope, false);
      }
      mount.innerHTML = html;
    }

    function renderTeamPreview() {
      var mount = $("teamPreviewMount");
      if (!mount) return;
      var candidates = state.sessions.filter(function (s) {
        return (s.teams && s.teams.length > 0) || (s.sixman && s.sixman.length > 0) || s.result;
      });
      if (!candidates.length) {
        mount.innerHTML = "";
        return;
      }
      var active = candidates.filter(function (s) { return s.slot === state.previewSlot; })[0] || candidates[0];
      var model = buildTeamPreviewModel(active);
      if (!model) { mount.innerHTML = ""; return; }

      var segHtml = candidates.length > 1
        ? '<div class="ud-seg-row" role="group" aria-label="편성 회차 선택">' + candidates.map(function (c) {
          var lbl = (c.slot === "tomorrow" ? "내일 회차" : "오늘 회차") + " (" + platformLabel(c.platform) + ")";
          return '<button type="button" class="ud-seg-btn" data-ud-prevslot="' + esc(c.slot) + '" aria-pressed="' + String(c.slot === active.slot) + '">' + esc(lbl) + "</button>";
        }).join("") + "</div>"
        : "";

      var teamGridCls = "ud-teams-grid" + (model.teams.length >= 3 ? " cols-3" : "");
      var teamsHtml = model.teams.map(function (t) {
        var cardCls = "ud-team tc" + ((t.index % 6) + 1) + (t.isWinner ? " winner" : "") + (t.isLoser ? " loser" : "");
        var rankTag = model.teams.length === 2
          ? (t.isWinner ? "🏆 승리" : (t.isLoser ? "💀 패배(벌칙)" : ""))
          : (t.rank === 1 ? "🥇 1위" : t.rank === 2 ? "🥈 2위" : t.rank === 3 ? "🥉 3위" : (t.isLoser ? "💀 최하위(벌칙)" : (t.rank ? t.rank + "위" : "")));
        var scoreBlock = t.attainmentPct != null
          ? '<div class="ud-team-score"><b>' + esc(t.attainmentPct) + '%</b><small>' + esc(t.score) + " / 목표 " + esc(t.goalScore) + "점</small></div>"
          : '<div class="ud-team-score"><b>' + esc(t.goalScore) + '점</b><small>팀 목표 · 합 ' + esc(t.tierSum) + "T</small></div>";

        var membersHtml = t.members.map(function (m) {
          var provBadge = m.tierInfo.isProvisionalSteam
            ? '<span class="ud-prov-steam">임시·스팀</span>'
            : "";
          var penBadge = m.zeroContribDeaths > 0
            ? '<span class="ud-pen-chip">기여0 사망 ' + m.deathPenaltyPts + "점</span>"
            : "";
          var toBadge = m.timedOutMatches > 0
            ? '<span class="ud-timeout-tag">시간 초과 · 0점</span>'
            : "";
          return "<li>" +
            '<span class="ud-m-left">' +
              (m.isCaptain ? '<span class="ud-cap-tag">👑 팀장</span>' : "") +
              "<b>" + esc(m.name) + "</b>" +
              '<span class="tier-badge' + (!m.tierInfo.isUnplaced ? (" t" + Math.round(m.tierInfo.tierNum)) : " first") + '" style="font-size:10.5px;padding:1px 6px;">' + esc(m.tierInfo.shortLabel) + "</span>" +
              provBadge + penBadge + toBadge +
            "</span>" +
            '<span class="ud-m-right">' + (m.points != null ? (esc(m.points) + "점") : ("목표 " + m.tierInfo.goal + "점")) + "</span>" +
          "</li>";
        }).join("");

        return '<div class="' + cardCls + '">' +
          '<div class="ud-team-h">' +
            '<div>' +
              '<div class="ud-team-name">' + esc(t.teamNo) + "팀 · " + esc(t.teamName) + (rankTag ? ' <small style="font-size:12px;">' + esc(rankTag) + "</small>" : "") + "</div>" +
              '<div class="ud-team-sub">팀장: ' + esc(t.captainName) + " · 티어합 " + esc(t.tierSum) + "T</div>" +
              '<div class="ud-vc-tag">' + esc(t.voiceRoom) + "</div>" +
            "</div>" +
            scoreBlock +
          "</div>" +
          '<ul class="ud-members">' + membersHtml + "</ul>" +
        "</div>";
      }).join("");

      var sixmanHtml = model.sixman.length
        ? '<div class="ud-sixman-bar">' +
            '<div class="ud-sixman-bar-h"><span>🪑 대기 식스맨 (' + model.sixman.length + '명)</span><span class="muted" style="font-size:11.5px;">불이익 0건 · 결원 시 즉시 투입 · 다음 회차 우선</span></div>' +
            '<div class="ud-roster-chips">' + model.sixman.map(function (sm) {
              return '<span class="ud-chip wait">대기 ' + sm.order + "번 · " + esc(sm.name) + ' <span class="ut">' + esc(sm.tierInfo.shortLabel) + "</span>" +
                (sm.tierInfo.isProvisionalSteam ? '<span class="ud-prov-steam">임시·스팀</span>' : "") + "</span>";
            }).join("") + "</div>" +
          "</div>"
        : "";

      var mvpHtml = model.mvp
        ? '<div class="ud-mvp-bar"><span>⭐ <b>MVP · ' + esc(sanitizeDisplayNick(model.mvp)) + "</b> (" + esc(model.mvp.tierLabel || (model.mvp.tier + "T")) + ")</span>" +
          '<span><b>' + esc(model.mvp.points) + "점</b> · 목표 대비 " + esc(model.mvp.overPct || model.mvp.attainmentPct) + "% (" + esc(model.mvp.kills) + "킬 · " + esc(model.mvp.damage) + "딜)</span></div>"
        : "";

      var resultHtml = model.loserTeam
        ? '<div class="ud-result-bar">' +
            '<div class="ud-result-top">' +
              '<b>🎭 벌칙 대상 팀: ' + esc(model.loserTeam.teamName) + "</b>" +
              '<span class="ud-bot-badge ' + (model.isConfirmed ? "confirmed" : "pending") + '">' + esc(model.botStatusLabel) + "</span>" +
            "</div>" +
            '<div class="ud-result-desc">' +
              '대상자: ' + esc(model.loserTeam.members.map(function (m) { return m.name; }).join(" · ")) + "<br>" +
              "벌칙: <b>" + esc(model.penaltyText) + "</b> · 비금전 벌칙만 진행" +
            "</div>" +
          "</div>"
        : "";

      mount.innerHTML =
        '<section class="card ud-preview-card" id="unmannedTeamPreviewCard" aria-labelledby="udPreviewHeading">' +
          '<div class="ud-preview-head">' +
            '<h2 class="card-h" id="udPreviewHeading">편성 결과 · 봇 확정 결과 &amp; 벌칙</h2>' +
            '<a class="link-btn" href="../killnaegi-board.html?obs=1">📺 방송 경주화면 (?obs=1) →</a>' +
          "</div>" +
          segHtml +
          '<div class="ud-preview-meta">' +
            platformBadgeHtml(model.platform, false) +
            '<span class="ud-format-pill">' + esc(model.formatLabel) + "</span>" +
            '<span class="ud-bot-badge ' + (model.isConfirmed ? "confirmed" : "pending") + '">' + esc(model.botStatusLabel) + "</span>" +
            '<span class="ud-zero-prize">벌칙 전용 · 비금전</span>' +
          "</div>" +
          '<div class="' + teamGridCls + '">' + teamsHtml + "</div>" +
          sixmanHtml +
          mvpHtml +
          resultHtml +
          '<p class="ud-rule-foot">팀장 = 최고티어 · 팀명 = 팀장명 · 기여0 사망(0킬·딜&lt;100)만 티어별 감점(1~1.5T -5 · 2~3T -4 · 4~5T -3 · 6~7T -2 · 8~9T -1 · 배치전 -2 / 이탈·늦부활 -10) · 개인할당 +30% · 큐 마감 이후 시작 판은 「시간 초과 · 0점」 · 🟡잠정 → 🟢확정 봇 자동 덮어쓰기</p>' +
        "</section>";
    }

    function renderQuickNickModal() {
      var mount = $("quickNickModalMount");
      if (!mount) return;
      if (!state.modal.open) {
        mount.innerHTML = "";
        return;
      }
      var plat = normPlatform(state.modal.platform);
      var pLbl = platformLabel(plat);
      var slotLbl = state.modal.slot === "tomorrow" ? "내일" : "오늘";
      var ph = plat === "kakao" ? "GmI_academyMRI" : "GmI_Muri";
      var subText = plat === "kakao"
        ? "이번 " + slotLbl + " 회차는 카카오 배그(카배) 킬내기예요. 카카오 배그 닉네임 한 줄만 적어 주시면 저장 후 바로 참가돼요."
        : "이번 " + slotLbl + " 회차는 스팀 배그 킬내기예요. 스팀 배그 닉네임 한 줄만 적어 주시면 저장 후 바로 참가돼요.";

      mount.innerHTML =
        '<div class="ud-modal-backdrop" id="udQuickNickBackdrop" role="dialog" aria-modal="true" aria-labelledby="udQuickNickTitle">' +
          '<div class="ud-modal">' +
            '<div class="ud-modal-h">' +
              '<h3 id="udQuickNickTitle">배그 닉 한 줄만 적어 주세요</h3>' +
              '<button type="button" class="ud-modal-close" data-ud-modal-close="1" aria-label="닫기">×</button>' +
            "</div>" +
            '<div style="margin-bottom:8px;">' + platformBadgeHtml(plat, false) + ' <span class="tag">' + esc(slotLbl) + " 회차 자동 참가</span></div>" +
            '<p class="ud-modal-sub">' + esc(subText) + "</p>" +
            '<label class="label" for="udQuickNickInput">' + esc(pLbl) + ' 배그 닉네임</label>' +
            '<input type="text" class="input" id="udQuickNickInput" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="예: ' + esc(ph) + '">' +
            '<p class="msg" id="udQuickNickErr" role="status">' + esc(state.modal.err || "") + "</p>" +
            '<div class="ud-modal-acts">' +
              '<button type="button" class="btn line" data-ud-modal-close="1"' + (state.modal.busy ? " disabled" : "") + ">닫기</button>" +
              '<button type="button" class="btn lime" id="udQuickNickSubmit" data-ud-modal-submit="1"' + (state.modal.busy ? " disabled" : "") + ">" + (state.modal.busy ? "저장·참가 중..." : "저장하고 바로 참가") + "</button>" +
            "</div>" +
          "</div>" +
        "</div>";

      var inp = $("udQuickNickInput");
      if (inp && typeof inp.focus === "function") {
        try { inp.focus(); } catch (e) {}
      }
    }

    function openQuickNickModal(sessionId, slot, platform) {
      state.modal = {
        open: true,
        sessionId: sessionId,
        slot: slot || "today",
        platform: normPlatform(platform),
        busy: false,
        err: ""
      };
      renderQuickNickModal();
    }

    function closeQuickNickModal() {
      state.modal.open = false;
      state.modal.err = "";
      state.modal.busy = false;
      renderQuickNickModal();
    }

    /* ── API 호출 ── */
    function extractApiError(r, fallback) {
      var msg = r && r.body && (
        r.body.message ||
        (r.body.error && (typeof r.body.error === "string" ? r.body.error : r.body.error.message))
      );
      return msg ? String(msg) : fallback;
    }

    function loadSessions() {
      var p = KR.token()
        ? KR.api("/api/killrace/auto/sessions").then(function (r) { return r && r.ok && r.body ? r.body : null; })
        : pubGet("/api/killrace/auto/sessions");
      return p.then(function (body) {
        if (!body || typeof body !== "object") return;
        var norm = normalizeSessionsPayload(body);
        if (norm.serverNow) state.serverSkew = norm.serverNow - Date.now();
        state.sessions = norm.list;
        renderSessions();
        renderTeamPreview();
      }).catch(function () {});
    }

    function loadAccounts() {
      if (!KR.token()) {
        state.accounts = { steamNick: "", kakaoNick: "" };
        state.accountsLoaded = true;
        renderDualAccounts();
        renderMyPlatformTier();
        return Promise.resolve();
      }
      return KR.api("/api/killrace/player-accounts").then(function (r) {
        if (r && r.ok && r.body) {
          state.accounts = normalizeAccountsPayload(r.body);
          state.accountsLoaded = true;
          renderDualAccounts();
          renderSessions();
          renderMyPlatformTier();
        }
      }).catch(function () {});
    }

    function loadSteamTiers() {
      return pubGet("/api/killrace/tiers?season=current").then(function (body) {
        if (!body || typeof body !== "object") return;
        var list = Array.isArray(body.list) ? body.list
          : (Array.isArray(body.players) ? body.players : null);
        if (!list) return;
        state.steamTiers = list;
        state.steamTiersLoaded = true;
        renderMyPlatformTier();
      }).catch(function () {});
    }

    function loadKakaoTiers() {
      return pubGet("/api/killrace/tiers?platform=kakao&season=current").then(function (body) {
        if (!body || typeof body !== "object") return;
        var list = Array.isArray(body.list) ? body.list
          : (Array.isArray(body.players) ? body.players : null);
        if (!list) return;
        state.kakaoTiers = list;
        state.kakaoTiersLoaded = true;
        renderMyPlatformTier();
        renderClanPlatformTiers("home");
        renderClanPlatformTiers("full");
      }).catch(function () {});
    }

    function savePlayerAccount(platform, nick) {
      var plat = normPlatform(platform);
      var cleaned = cleanNick(nick);
      var payload = { platform: plat, nick: cleaned, source: "app" };
      if (plat === "kakao") payload.kakaoNick = cleaned;
      else payload.steamNick = cleaned;
      return KR.api("/api/killrace/player-accounts", payload, "POST").then(function (r) {
        if (r && r.ok) {
          if (r.body) {
            var next = normalizeAccountsPayload(r.body);
            if (next.steamNick) state.accounts.steamNick = next.steamNick;
            if (next.kakaoNick) state.accounts.kakaoNick = next.kakaoNick;
          }
          if (plat === "kakao") state.accounts.kakaoNick = cleaned;
          else state.accounts.steamNick = cleaned;
          state.accountsLoaded = true;
        }
        return r;
      }).catch(function () {
        return { ok: false, status: 0, body: {} };
      });
    }

    function performJoin(sessionId, slot, platform) {
      var plat = normPlatform(platform);
      var slotKo = slot === "tomorrow" ? "내일" : "오늘";
      state.busySessionId = sessionId;
      state.toast = { text: "디스코드와 동기화하는 중이에요...", ok: true };
      renderSessions();

      return KR.api("/api/killrace/auto/join", {
        sessionId: sessionId,
        slot: slot,
        platform: plat,
        source: "app"
      }, "POST").then(function (r) {
        state.busySessionId = null;
        if (r && r.ok) {
          var acctNick = myNickForPlatform(plat) || (r.body && (r.body.nick || r.body.pubgName)) || "";
          var tierTxt = (r.body && r.body.tierLabel) || "";
          state.toast = {
            text: "✅ " + slotKo + " " + platformBracket(plat) + " 킬내기 참가 완료!" + (acctNick ? (" (계정: " + acctNick + (tierTxt ? " · " + tierTxt : "") + ")") : ""),
            ok: true
          };
          renderSessions();
          return loadSessions();
        }
        var code = (r && (r.code || (r.body && (r.body.code || (r.body.error && r.body.error.code))))) || "";
        if (MISSING_ACCT_CODES[code]) {
          state.toast = { text: "", ok: true };
          renderSessions();
          openQuickNickModal(sessionId, slot, plat);
          return;
        }
        state.toast = {
          text: extractApiError(r, "참가 신청을 처리하지 못했어요. 잠시 뒤 다시 눌러 주세요."),
          ok: false
        };
        renderSessions();
      }).catch(function () {
        state.busySessionId = null;
        state.toast = {
          text: "참가 신청을 처리하지 못했어요. 잠시 뒤 다시 눌러 주세요.",
          ok: false
        };
        renderSessions();
      });
    }

    function performCancel(sessionId, slot, platform) {
      var plat = normPlatform(platform);
      var slotKo = slot === "tomorrow" ? "내일" : "오늘";
      state.busySessionId = sessionId;
      state.toast = { text: "취소를 반영하는 중이에요...", ok: true };
      renderSessions();

      return KR.api("/api/killrace/auto/cancel", {
        sessionId: sessionId,
        slot: slot,
        platform: plat,
        source: "app"
      }, "POST").then(function (r) {
        state.busySessionId = null;
        if (r && r.ok) {
          state.toast = {
            text: "🗑️ " + slotKo + " " + platformBracket(plat) + " 킬내기 신청이 취소됐어요.",
            ok: true
          };
          renderSessions();
          return loadSessions();
        }
        state.toast = {
          text: extractApiError(r, "취소하지 못했어요. 잠시 뒤 다시 시도해 주세요."),
          ok: false
        };
        renderSessions();
      }).catch(function () {
        state.busySessionId = null;
        state.toast = {
          text: "취소하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
          ok: false
        };
        renderSessions();
      });
    }

    /* ── 이벤트 바인딩 ── */
    doc.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!t || typeof t.closest !== "function") return;

      var actBtn = t.closest("[data-ud-act]");
      if (actBtn) {
        var act = actBtn.getAttribute("data-ud-act");
        var sid = actBtn.getAttribute("data-ud-sid");
        var slot = actBtn.getAttribute("data-ud-slot") || "today";
        var plat = normPlatform(actBtn.getAttribute("data-ud-plat"));
        if (!KR.token()) { KR.login(); return; }
        if (act === "join") {
          if (state.accountsLoaded && !myNickForPlatform(plat)) {
            openQuickNickModal(sid, slot, plat);
            return;
          }
          performJoin(sid, slot, plat);
        } else if (act === "cancel") {
          performCancel(sid, slot, plat);
        }
        return;
      }

      var saveAcctBtn = t.closest("[data-ud-save-acct]");
      if (saveAcctBtn) {
        var pKey = normPlatform(saveAcctBtn.getAttribute("data-ud-save-acct"));
        var scope = saveAcctBtn.getAttribute("data-ud-scope") || "home";
        var inp = $(pKey === "kakao" ? ("udKakaoInput-" + scope) : ("udSteamInput-" + scope));
        var val = inp ? String(inp.value || "").trim() : "";
        if (!val && pKey === "steam") {
          state.acctMsg.steam = "스팀 배그 닉네임을 적어 주세요.";
          state.acctMsg.steamOk = false;
          renderDualAccounts();
          return;
        }
        if (!val && pKey === "kakao") {
          state.acctMsg.kakao = "카카오 배그 닉네임을 적어 주세요. (예: GmI_academyMRI)";
          state.acctMsg.kakaoOk = false;
          renderDualAccounts();
          return;
        }
        saveAcctBtn.disabled = true;
        savePlayerAccount(pKey, val).then(function (r) {
          if (r && r.ok) {
            state.acctMsg[pKey] = "✅ " + platformLabel(pKey) + " 배그 닉네임이 저장됐어요.";
            state.acctMsg[pKey + "Ok"] = true;
          } else {
            state.acctMsg[pKey] = extractApiError(r, "저장에 실패했어요. 닉네임을 다시 확인해 주세요.");
            state.acctMsg[pKey + "Ok"] = false;
          }
          renderDualAccounts();
          renderMyPlatformTier();
          renderSessions();
        }).catch(function () {
          state.acctMsg[pKey] = "저장에 실패했어요. 잠시 뒤 다시 시도해 주세요.";
          state.acctMsg[pKey + "Ok"] = false;
          renderDualAccounts();
        });
        return;
      }

      var ptab = t.closest("[data-ud-ptab]");
      if (ptab) {
        var tabScope = ptab.getAttribute("data-ud-ptab");
        var nextPlat = normPlatform(ptab.getAttribute("data-ud-plat"));
        if (tabScope === "my") {
          state.myTierPlatform = nextPlat;
          renderMyPlatformTier();
        } else if (tabScope === "home") {
          state.homeTierPlatform = nextPlat;
          renderClanPlatformTiers("home");
        } else if (tabScope === "full") {
          state.fullTierPlatform = nextPlat;
          renderClanPlatformTiers("full");
        }
        return;
      }

      var kFilter = t.closest("[data-ud-kfilter]");
      if (kFilter) {
        var fScope = kFilter.getAttribute("data-ud-kfilter");
        var fVal = kFilter.getAttribute("data-ud-kval") || "all";
        if (fScope === "home") { state.kakaoHomeFilter = fVal; renderClanPlatformTiers("home"); }
        if (fScope === "full") { state.kakaoFullFilter = fVal; renderClanPlatformTiers("full"); }
        return;
      }

      var prevSlotBtn = t.closest("[data-ud-prevslot]");
      if (prevSlotBtn) {
        state.previewSlot = prevSlotBtn.getAttribute("data-ud-prevslot") || "today";
        renderTeamPreview();
        return;
      }

      var closeModalBtn = t.closest("[data-ud-modal-close]");
      if (closeModalBtn) {
        closeQuickNickModal();
        return;
      }

      var submitModalBtn = t.closest("[data-ud-modal-submit]");
      if (submitModalBtn) {
        var mInp = $("udQuickNickInput");
        var nickVal = mInp ? String(mInp.value || "").trim() : "";
        if (!nickVal) {
          state.modal.err = platformLabel(state.modal.platform) + " 배그 닉네임 한 줄을 적어 주세요.";
          renderQuickNickModal();
          return;
        }
        state.modal.busy = true;
        state.modal.err = "";
        renderQuickNickModal();
        var mSid = state.modal.sessionId;
        var mSlot = state.modal.slot;
        var mPlat = state.modal.platform;
        savePlayerAccount(mPlat, nickVal).then(function (r) {
          if (!r || !r.ok) {
            state.modal.busy = false;
            state.modal.err = extractApiError(r, "닉네임 등록에 실패했어요. 대소문자·언더바를 확인해 주세요.");
            renderQuickNickModal();
            return;
          }
          closeQuickNickModal();
          renderDualAccounts();
          renderMyPlatformTier();
          performJoin(mSid, mSlot, mPlat);
        }).catch(function () {
          state.modal.busy = false;
          state.modal.err = "닉네임 등록에 실패했어요. 잠시 뒤 다시 시도해 주세요.";
          renderQuickNickModal();
        });
      }
    });

    doc.addEventListener("input", function (ev) {
      var t = ev.target;
      if (!t || typeof t.getAttribute !== "function") return;
      var kSearch = t.getAttribute("data-ud-ksearch");
      if (kSearch === "home") {
        state.kakaoHomeQuery = t.value;
        updateKakaoTierResults("home");
      } else if (kSearch === "full") {
        state.kakaoFullQuery = t.value;
        updateKakaoTierResults("full");
      }
    });

    doc.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && state.modal.open) {
        closeQuickNickModal();
      } else if (ev.key === "Enter" && state.modal.open && ev.target && ev.target.id === "udQuickNickInput") {
        var btn = $("udQuickNickSubmit");
        if (btn && typeof btn.click === "function") btn.click();
      }
    });

    /* ── 초기 실행 & 주기 폴링 ── */
    renderDualAccounts();
    renderMyPlatformTier();
    renderClanPlatformTiers("home");
    renderClanPlatformTiers("full");
    loadAccounts();
    loadSessions();
    loadSteamTiers();
    loadKakaoTiers();

    if (typeof win.setInterval === "function") {
      win.setInterval(tickSessionCountdowns, 1000);
      win.setInterval(function () {
        if (doc.hidden === true || doc.visibilityState === "hidden") return;
        if (!state.busySessionId) loadSessions();
      }, 15000);
    }
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("visibilitychange", function () {
        if (doc.hidden !== true && doc.visibilityState !== "hidden" && !state.busySessionId) {
          loadSessions();
        }
      });
    }

    return {
      state: state,
      loadSessions: loadSessions,
      loadAccounts: loadAccounts,
      loadKakaoTiers: loadKakaoTiers,
      openQuickNickModal: openQuickNickModal,
      closeQuickNickModal: closeQuickNickModal,
      tickSessionCountdowns: tickSessionCountdowns,
      updateKakaoTierResults: updateKakaoTierResults,
      renderSessions: renderSessions,
      renderDualAccounts: renderDualAccounts,
      renderMyPlatformTier: renderMyPlatformTier,
      renderClanPlatformTiers: renderClanPlatformTiers,
      renderTeamPreview: renderTeamPreview
    };
  }

  var api = {
    TIER_GOAL: TIER_GOAL,
    TIER_ALLOT: TIER_ALLOT,
    TIER_DEATH_PENALTY: TIER_DEATH_PENALTY,
    TIER_KO: TIER_KO,
    normPlatform: normPlatform,
    platformLabel: platformLabel,
    platformBracket: platformBracket,
    sanitizeDisplayNick: sanitizeDisplayNick,
    computeSignupDeadline: computeSignupDeadline,
    formatCountdown: formatCountdown,
    normalizeTierKey: normalizeTierKey,
    resolvePlatformTier: resolvePlatformTier,
    computeFormatPlan: computeFormatPlan,
    pickCaptain: pickCaptain,
    buildVoiceRoomName: buildVoiceRoomName,
    buildTeamPreviewModel: buildTeamPreviewModel,
    normalizeSessionsPayload: normalizeSessionsPayload,
    normalizeAccountsPayload: normalizeAccountsPayload,
    createController: createController
  };

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.KR_DUAL = api;
    if (root.document && root.KR) {
      root.KR_DUAL_CTRL = createController(root, root.document);
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
