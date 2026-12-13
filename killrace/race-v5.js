(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (typeof root === "object" && root) {
    root.KillraceV5 = api;
  }
})(typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ── 정본 상수 (q_1797158 · q_1797159 · q_1797160 · q_1797161 · q_1797162 · Part B) ── */

  // 티어별 기여 0 사망 감점 정본 (0킬 & 개인 딜 100 미만일 때만 적용)
  var TIER_DEATH_PENALTY = Object.freeze({
    "1": -5,
    "1.5": -5,
    "2": -4,
    "3": -4,
    "4": -3,
    "5": -3,
    "6": -2,
    "7": -2,
    "8": -1,
    "9": -1,
    "unplaced": -2
  });

  // 티어별 개인 할당 정본 (기존 대비 +30% 반올림, ×80% 목표반영)
  var TIER_ALLOT = Object.freeze({
    "1": Object.freeze({ allot: 83, goal: 66 }),
    "1.5": Object.freeze({ allot: 72, goal: 57 }),
    "2": Object.freeze({ allot: 55, goal: 44 }),
    "3": Object.freeze({ allot: 42, goal: 33 }),
    "4": Object.freeze({ allot: 35, goal: 28 }),
    "5": Object.freeze({ allot: 29, goal: 23 }),
    "6": Object.freeze({ allot: 21, goal: 17 }),
    "7": Object.freeze({ allot: 17, goal: 14 }),
    "8": Object.freeze({ allot: 14, goal: 11 }),
    "9": Object.freeze({ allot: 10, goal: 8 }),
    "unplaced": Object.freeze({ allot: 17, goal: 14 })
  });

  // 상금 0 · 벌칙만 정본
  var PRIZE_POLICY = Object.freeze({
    prizePoolKrw: 0,
    penaltyOnly: true,
    attainmentCapPct: null
  });

  // GmI 마크 정본 팀별 고정 HEX 팔레트 (Part B)
  var GMI_TEAM_COLORS = Object.freeze([
    Object.freeze({ index: 1, name: "G 크림슨", obs: "#FF3352", sheetHeader: "#D92642", sheetTint: "#FFF0F2" }),
    Object.freeze({ index: 2, name: "m 시안", obs: "#00D9FF", sheetHeader: "#0284C7", sheetTint: "#ECFAFF" }),
    Object.freeze({ index: 3, name: "I 에메랄드", obs: "#1AE66B", sheetHeader: "#15803D", sheetTint: "#ECFDF3" }),
    Object.freeze({ index: 4, name: "로열 바이올렛", obs: "#B47CFF", sheetHeader: "#7C3AED", sheetTint: "#F5F0FF" }),
    Object.freeze({ index: 5, name: "앰버 골드", obs: "#FFB830", sheetHeader: "#C26B00", sheetTint: "#FFF8EB" }),
    Object.freeze({ index: 6, name: "소프트 로즈", obs: "#F0A3CF", sheetHeader: "#BE185D", sheetTint: "#FDF2F8" })
  ]);

  var LAST_PLACE_BAR_COLOR = "#EF4444";
  var AHEAD_COLOR = "#22C55E";
  var WAIT_COLOR = "#9CA3AF";
  var POLL_INTERVAL_MS = 20000;
  var GRACE_DURATION_MS = 5 * 60 * 1000;
  var RANK_BANNER_DURATION_MS = 3000;
  var CONFIRM_FLASH_DURATION_MS = 700;
  var YUBISEO_COOLDOWN_MS = 30000;
  var YUBISEO_DISPLAY_MS = 5500;
  var LEAVE_OR_LATE_REVIVE_PENALTY = -10;

  var INPUT_RULE_COPY = "선택 입력(🟡 잠정) · 다음 판 비행기에서 뛰어내리기 전까지 · 봇 집계 시 🟢 자동 확정";

  // Part B 최종 확정 유비서 한마디 대사 세트 (8종+)
  var YUBISEO_LINES = Object.freeze({
    overtake: Object.freeze([
      "{team} 역전?! 선두 자리 뺏겼는데 어떡해~",
      "오~ {team} 치고 올라왔다! 지금 1등 교체!",
      "{prev} 잠깐 방심한 사이에 {team} 1위 탈환~"
    ]),
    bot_confirm_rank: Object.freeze([
      "잠깐, 봇 확정 뜨니까 순위 바뀌었어! 진짜 점수는 지금부터야~"
    ]),
    bot_confirm_deduct: Object.freeze([
      "봇 집계 확정! {team} 봇 킬 빠져서 -{diff}점 조정됐어~"
    ]),
    chicken: Object.freeze([
      "{team} 치킨! 방금 판 제대로 터졌네~",
      "와 {team} +{pts}점?! 이 기세면 목표 코앞이야!"
    ]),
    crisis: Object.freeze([
      "{team} 지금 벌칙 1순위야… 다음 판 꼭 살려와!",
      "{team} 슬슬 위험해~ 벌칙 피하려면 지금부터야!"
    ]),
    goal_reached: Object.freeze([
      "{team} 목표 100% 돌파! 먼저 도착했네~"
    ]),
    zero_contrib: Object.freeze([
      "어라, 방금 0킬 100딜 미만 감점 떴어… 다음 판엔 쏴보자!"
    ]),
    grace: Object.freeze([
      "22시 끝! 5분 뒤 마지막 판까지 확정되면 벌칙 팀 발표할게~",
      "경기 끝! 5분 동안 마지막 판 입력하면 최종 결과 나와~"
    ]),
    final: Object.freeze([
      "최종 확정! 우승 {winTeam}, 벌칙 {loseTeam} 당첨~ 수고했어!"
    ])
  });

  /* ── 유틸 ── */

  function isStrictNumber(v) {
    if (v === null || v === undefined || typeof v === "boolean") return false;
    if (typeof v === "string") {
      var trimmed = v.trim();
      if (!trimmed) return false;
      var num = Number(trimmed);
      return isFinite(num);
    }
    return typeof v === "number" && isFinite(v);
  }

  function normalizeTierKey(tierVal, isUnplaced) {
    if (isUnplaced) return "unplaced";
    if (tierVal === null || tierVal === undefined || tierVal === "") return "unplaced";
    if (typeof tierVal === "string") {
      var s = tierVal.trim();
      if (!s || /배치|첫참가|unplaced/i.test(s)) return "unplaced";
      s = s.replace(/[tT티어\s]/g, "");
      if (!s) return "unplaced";
      tierVal = Number(s);
    }
    var n = Number(tierVal);
    if (!isFinite(n) || n < 1 || n > 9) return "unplaced";
    if (Math.abs(n - 1.5) < 0.01) return "1.5";
    return String(Math.round(n));
  }

  function deathPenaltyForTier(tierVal, isUnplaced) {
    var key = normalizeTierKey(tierVal, isUnplaced);
    return TIER_DEATH_PENALTY[key] != null ? TIER_DEATH_PENALTY[key] : TIER_DEATH_PENALTY.unplaced;
  }

  function allotForTier(tierVal, isUnplaced) {
    var key = normalizeTierKey(tierVal, isUnplaced);
    return TIER_ALLOT[key] || TIER_ALLOT.unplaced;
  }

  function teamColorFor(team, idx) {
    var explicit = team && typeof team.color === "string" && /^#[0-9a-fA-F]{6}$/.test(team.color.trim())
      ? team.color.trim()
      : "";
    if (explicit) return explicit;
    var numIdx = null;
    if (team && isStrictNumber(team.teamIndex)) {
      numIdx = Math.max(1, Math.floor(Number(team.teamIndex))) - 1;
    } else if (team && team.name) {
      var m = /(\d+)\s*팀/.exec(String(team.name));
      if (m) numIdx = Math.max(1, Number(m[1])) - 1;
    }
    if (numIdx == null) numIdx = Math.max(0, Number(idx) || 0);
    return GMI_TEAM_COLORS[numIdx % GMI_TEAM_COLORS.length].obs;
  }

  /* ── 배치(잠정) vs 첫참가 판별 (q_1797159) ── */

  function isPlacementProvisional(o) {
    if (!o || typeof o !== "object") return false;
    var src = String(o.tierSource || o.tier_source || "").trim().toLowerCase();
    if (
      src === "killrace" || src === "official" || src === "season" ||
      src === "record" || src === "records" || src === "live" ||
      src === "match" || src === "matches"
    ) {
      return false;
    }
    if (
      src === "placement" || src === "placement_provisional" ||
      src === "provisional_placement" || src === "placement_pending" ||
      src === "batch_placement" || src === "배치(잠정)" || src === "배치"
    ) {
      return true;
    }
    if (o.placementProvisional === true || o.isPlacementProvisional === true || o.provisionalPlacement === true) {
      return true;
    }
    var lbl = String(o.tierLabel || o.gradeLabel || "").trim();
    if (/배치\s*\(잠정\)|잠정\s*배치/.test(lbl)) return true;
    var raw = o.relativeTier != null ? o.relativeTier : o.tier;
    if (typeof raw === "string" && /배치\s*\(잠정\)|잠정\s*배치/.test(raw)) return true;
    return false;
  }

  /* ── 기여 0 사망 감점 판정 (q_1797160 §3 + Part B 4대 경계값) ── */

  function isZeroContribution(kills, damage) {
    // 경계값 (1): 킬·딜 둘 다 숫자 입력된 경우에만 판정 (빈 칸 오감점 차단)
    if (!isStrictNumber(kills) || !isStrictNumber(damage)) return false;
    var k = Number(kills);
    var d = Number(damage);
    // 경계값 (2) & (3): 킬 === 0 && 딜 < 100 (99딜 감점, 100딜 감점 0, 1킬+50딜 감점 0)
    return k === 0 && d < 100;
  }

  function calcZeroContribDeathPenalty(playerRound) {
    if (!playerRound || typeof playerRound !== "object") return 0;
    // 경계값 (4): 이탈/늦은 부활은 -10 고정 우선
    if (
      playerRound.leave === true ||
      playerRound.lateRevive === true ||
      playerRound.lateRevivePenalty === true ||
      playerRound.reviveOut === true
    ) {
      return LEAVE_OR_LATE_REVIVE_PENALTY;
    }
    // 명시적으로 생존(dead === false)이면 감점 없음; 시트처럼 dead 컬럼이 없으면 기여0 판정 진행
    if (playerRound.dead === false) return 0;
    if (!isZeroContribution(playerRound.kills, playerRound.damage)) return 0;
    var unplaced = !!(
      playerRound.isUnplaced === true ||
      playerRound.isFirstParticipation === true ||
      playerRound.tier == null ||
      playerRound.tier === "" ||
      /배치|첫참가/.test(String(playerRound.tier))
    );
    return deathPenaltyForTier(playerRound.tier, unplaced);
  }

  /* ── 라운드 정규화 & 점수 계산 (q_1797162: 🟡잠정 / 🟢확정 / 시간초과 0점) ── */

  function normalizeRoundStatus(r) {
    if (!r || typeof r !== "object") return "pending";
    var raw = String(r.status || r.state || r.source || "").trim().toLowerCase();
    if (
      r.timeoutZero === true || r.overtimeZero === true || r.isTimeoutZero === true ||
      raw === "timeout_zero" || raw === "overtime_zero" || raw === "timeout" ||
      raw === "시간초과" || raw === "시간 초과" || /시간\s*초과/.test(String(r.note || r.reason || ""))
    ) {
      return "timeout_zero";
    }
    if (raw === "confirmed" || raw === "verified" || raw === "bot" || raw === "api" || r.confirmed === true || r.verified === true) {
      return "confirmed";
    }
    if (raw === "provisional" || raw === "manual" || raw === "sheet" || raw === "pending_api" || r.provisional === true) {
      return "provisional";
    }
    if (raw === "pending" || raw === "unentered" || raw === "waiting") {
      return "pending";
    }
    // 점수나 플레이어 입력이 있으면 잠정으로 간주
    if (isStrictNumber(r.score) || isStrictNumber(r.kills) || (Array.isArray(r.players) && r.players.some(function (p) { return isStrictNumber(p && p.kills) || isStrictNumber(p && p.damage); }))) {
      return "provisional";
    }
    return "pending";
  }

  function evaluateRound(r) {
    var status = normalizeRoundStatus(r);
    var seq = isStrictNumber(r && r.seq) ? Number(r.seq) : (isStrictNumber(r && r.round) ? Number(r.round) : 0);
    var players = Array.isArray(r && r.players) ? r.players : [];

    // 시간 초과 · 0점: 점수 0 고정, 확정 완료 판으로 취급 (대기 판으로 오인 금지!)
    if (status === "timeout_zero") {
      return {
        seq: seq,
        status: "timeout_zero",
        settled: true,
        entered: true,
        score: 0,
        kills: 0,
        damage: 0,
        chicken: false,
        deathPenalty: 0,
        zeroContribCount: 0,
        botExcludedDelta: 0,
        note: (r && r.note) || "시간 초과 · 0점",
        players: []
      };
    }

    if (status === "pending") {
      return {
        seq: seq,
        status: "pending",
        settled: false,
        entered: false,
        score: 0,
        kills: 0,
        damage: 0,
        chicken: false,
        deathPenalty: 0,
        zeroContribCount: 0,
        botExcludedDelta: 0,
        note: "",
        players: []
      };
    }

    var totalKills = 0;
    var totalDmg = 0;
    var deathPen = 0;
    var zeroCnt = 0;
    var normPlayers = players.map(function (p) {
      var hasK = isStrictNumber(p && p.kills);
      var hasD = isStrictNumber(p && p.damage);
      var k = hasK ? Number(p.kills) : null;
      var d = hasD ? Number(p.damage) : null;
      if (hasK) totalKills += k;
      if (hasD) totalDmg += d;
      var pen = calcZeroContribDeathPenalty(p);
      deathPen += pen;
      var zc = isZeroContribution(p && p.kills, p && p.damage) && p.dead !== false;
      if (zc) zeroCnt++;
      return {
        nick: (p && (p.discordNick || p.discord || p.nick || p.ign || p.name)) || "",
        ign: (p && (p.ign || p.pubgName || p.nick || p.discordNick)) || "",
        tier: p ? p.tier : null,
        kills: k,
        damage: d,
        zeroContrib: zc,
        penalty: pen
      };
    });

    if (!players.length) {
      if (isStrictNumber(r && r.kills)) totalKills = Number(r.kills);
      if (isStrictNumber(r && r.damage)) totalDmg = Number(r.damage);
      if (isStrictNumber(r && r.deathPenalty)) deathPen = Number(r.deathPenalty);
      else if (isStrictNumber(r && r.penalty)) deathPen = -Math.abs(Number(r.penalty));
    }

    var chicken = !!(r && (r.chicken === true || r.chicken === "O" || r.chicken === "o" || Number(r.chicken) > 0 || Number(r.place) === 1));
    var dmgPts = Math.floor(Math.max(0, totalDmg) / 100);
    var chickenPts = chicken ? 8 : 0;
    var computedScore = totalKills + dmgPts + chickenPts + deathPen;
    var finalScore = isStrictNumber(r && r.score) ? Number(r.score) : computedScore;

    var botExcludedDelta = 0;
    if (isStrictNumber(r && r.botExcludedDelta)) {
      botExcludedDelta = Number(r.botExcludedDelta);
    } else if (status === "confirmed" && isStrictNumber(r && r.provisionalScore)) {
      botExcludedDelta = finalScore - Number(r.provisionalScore);
    }

    return {
      seq: seq,
      status: status,
      settled: status === "confirmed",
      entered: true,
      score: finalScore,
      kills: totalKills,
      damage: totalDmg,
      chicken: chicken,
      deathPenalty: deathPen,
      zeroContribCount: zeroCnt,
      botExcludedDelta: botExcludedDelta,
      note: (r && r.note) || "",
      players: normPlayers
    };
  }

  /* ── 시각 · 페이스선 · 22:00+5분 입력 유예 상태 (q_1797160 + q_1797161) ── */

  function computeTimeState(nowMs, startMs, endMs, graceDurationMs) {
    var graceMs = isStrictNumber(graceDurationMs) ? Number(graceDurationMs) : GRACE_DURATION_MS;
    var now = isStrictNumber(nowMs) ? Number(nowMs) : Date.now();
    var start = isStrictNumber(startMs) ? Number(startMs) : now;
    var end = isStrictNumber(endMs) ? Number(endMs) : start + 120 * 60000;
    var graceEnd = end + graceMs;
    var duration = Math.max(1, end - start);

    if (now < start) {
      return {
        status: "pre",
        pacePct: 0,
        elapsedRatio: 0,
        remainMs: end - start,
        graceRemainMs: graceMs,
        graceRemainSec: Math.ceil(graceMs / 1000),
        label: "시작 대기"
      };
    }
    if (now < end) {
      var ratio = Math.max(0, Math.min(1, (now - start) / duration));
      return {
        status: "live",
        pacePct: Math.round(ratio * 1000) / 10,
        elapsedRatio: ratio,
        remainMs: Math.max(0, end - now),
        graceRemainMs: graceMs,
        graceRemainSec: Math.ceil(graceMs / 1000),
        label: "진행 중"
      };
    }
    if (now < graceEnd) {
      var gRem = Math.max(0, graceEnd - now);
      return {
        status: "grace",
        pacePct: 100,
        elapsedRatio: 1,
        remainMs: 0,
        graceRemainMs: gRem,
        graceRemainSec: Math.ceil(gRem / 1000),
        label: "마지막 판 입력 유예 (5분)"
      };
    }
    return {
      status: "final",
      pacePct: 100,
      elapsedRatio: 1,
      remainMs: 0,
      graceRemainMs: 0,
      graceRemainSec: 0,
      label: "최종 결과 확정"
    };
  }

  /* ── 유비서 한마디 템플릿 & 발화 판정 (교전 중 절대 금지 · 30초+ 쿨타임) ── */

  function formatTemplate(tpl, vars) {
    return String(tpl || "").replace(/\{(\w+)\}/g, function (_, k) {
      return vars && vars[k] != null ? String(vars[k]) : "";
    });
  }

  function pickLine(category, vars, seed) {
    var list = YUBISEO_LINES[category];
    if (!list || !list.length) return "";
    var idx = Math.abs(Number(seed) || 0) % list.length;
    return formatTemplate(list[idx], vars);
  }

  var IN_MATCH_PHASES = Object.freeze(["in_match", "playing", "combat", "live", "in_progress"]);
  function isInMatchPhase(phase) {
    var p = String(phase || "in_match").trim().toLowerCase();
    return IN_MATCH_PHASES.indexOf(p) >= 0;
  }

  function evaluateYubiseoTrigger(state, prevState, opts) {
    opts = opts || {};
    var nowMs = state.nowMs;
    var phase = String(state.phase || "in_match").trim().toLowerCase();
    var cooldownMs = isStrictNumber(opts.cooldownMs) ? Number(opts.cooldownMs) : YUBISEO_COOLDOWN_MS;
    var lastSpokenAt = prevState && isStrictNumber(prevState.lastYubiseoAt) ? Number(prevState.lastYubiseoAt) : -Infinity;

    // HARD GATE: 교전 중(in_match / playing / combat / live / in_progress)에는 절대 발화 금지!
    if (isInMatchPhase(phase)) {
      return null;
    }

    // 종료 5분 유예 / 최종 확정 전환은 시간 상태 전환 시 1회 발화
    var prevTimeStatus = prevState && prevState.timeState ? prevState.timeState.status : null;
    if (state.timeState.status === "final" && prevTimeStatus !== "final") {
      var winner = state.teams[0];
      var loser = state.teams.length >= 2 ? state.teams[state.teams.length - 1] : null;
      return {
        type: "final",
        phase: "final",
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("final", {
          winTeam: winner ? winner.name : "1위팀",
          loseTeam: loser ? loser.name : "꼴찌팀"
        }, 0)
      };
    }
    if (state.timeState.status === "grace" && prevTimeStatus !== "grace") {
      return {
        type: "grace",
        phase: "grace",
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("grace", {}, 0)
      };
    }

    // 경기 중 일반 발화는 오직 판 끝난 직후(phase === "post_round")에만 허용!
    if (phase !== "post_round") return null;

    // 30초+ 쿨타임 체크
    if (nowMs - lastSpokenAt < cooldownMs) return null;

    var seed = state.tickSeed || state.maxEnteredRounds || 0;
    var prevLeader = prevState && prevState.teams && prevState.teams[0] ? prevState.teams[0].name : null;
    var curLeader = state.teams[0] || null;

    // 1) 목표 100% 신규 돌파
    var newlyReached = state.teams.filter(function (t) {
      if (t.progressPct < 100) return false;
      var prev = prevState && prevState.byName ? prevState.byName[t.name] : null;
      return !prev || prev.progressPct < 100;
    })[0];
    if (newlyReached) {
      return {
        type: "goal_reached",
        phase: "post_round",
        team: newlyReached.name,
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("goal_reached", { team: newlyReached.name }, seed)
      };
    }

    // 2) 봇 확정 순위변동 또는 1위 역전 (선두 교체)
    var hasBotConfirmThisTick = state.teams.some(function (t) { return t.confirmFlashJustTriggered === true; });
    var anyRankChanged = state.teams.some(function (t) { return t.prevRank != null && t.prevRank !== t.rank; });
    if (hasBotConfirmThisTick && anyRankChanged) {
      return {
        type: "bot_confirm_rank",
        phase: "post_round",
        team: curLeader ? curLeader.name : "",
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("bot_confirm_rank", { team: curLeader ? curLeader.name : "" }, seed)
      };
    }

    if (curLeader && prevLeader && curLeader.name !== prevLeader) {
      return {
        type: "overtake",
        phase: "post_round",
        team: curLeader.name,
        prevLeader: prevLeader,
        rank: 1,
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("overtake", { team: curLeader.name, prev: prevLeader }, seed)
      };
    }

    // 2.5) 봇 확정 차감 (봇 킬 제외로 점수 하향 조정)
    var deductedTeam = state.teams.filter(function (t) {
      return t.confirmFlashJustTriggered === true && t.confirmFlashDelta < 0;
    })[0];
    if (deductedTeam) {
      return {
        type: "bot_confirm_deduct",
        phase: "post_round",
        team: deductedTeam.name,
        diff: Math.abs(deductedTeam.confirmFlashDelta),
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("bot_confirm_deduct", { team: deductedTeam.name, diff: Math.abs(deductedTeam.confirmFlashDelta) }, seed)
      };
    }

    // 3) 방금 판 치킨 · 대량득점
    var bigRoundTeam = null;
    state.teams.forEach(function (t) {
      var prev = prevState && prevState.byName ? prevState.byName[t.name] : null;
      var latest = t.latestEnteredRound;
      if (!latest) return;
      var isNew = !prev || prev.enteredRounds < t.enteredRounds;
      if (isNew && (latest.chicken || latest.score >= 25)) {
        if (!bigRoundTeam || latest.score > bigRoundTeam.latestEnteredRound.score) bigRoundTeam = t;
      }
    });
    if (bigRoundTeam) {
      var lr = bigRoundTeam.latestEnteredRound;
      return {
        type: "chicken",
        phase: "post_round",
        team: bigRoundTeam.name,
        pts: lr.score,
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("chicken", { team: bigRoundTeam.name, pts: lr.score }, lr.chicken ? 0 : 1)
      };
    }

    // 4) 기여 0 감점 발생
    var hasNewZeroContrib = state.teams.some(function (t) {
      var prev = prevState && prevState.byName ? prevState.byName[t.name] : null;
      var latest = t.latestEnteredRound;
      if (!latest || latest.zeroContribCount <= 0) return false;
      return !prev || prev.enteredRounds < t.enteredRounds;
    });
    if (hasNewZeroContrib) {
      return {
        type: "zero_contrib",
        phase: "post_round",
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("zero_contrib", {}, seed)
      };
    }

    // 5) 꼴찌 · 벌칙 위기
    var crisisTeam = state.teams.filter(function (t) { return t.paceStatus === "behind"; }).slice(-1)[0];
    if (crisisTeam) {
      return {
        type: "crisis",
        phase: "post_round",
        team: crisisTeam.name,
        needPerRound: crisisTeam.ptsPerRoundNeeded,
        at: nowMs,
        expiresAt: nowMs + YUBISEO_DISPLAY_MS,
        text: pickLine("crisis", { team: crisisTeam.name, need: crisisTeam.ptsPerRoundNeeded }, seed)
      };
    }

    return null;
  }

  /* ── 핵심 경주 스냅샷 계산 (순수 함수) ── */

  function computeRaceSnapshot(raw, prevState, opts) {
    opts = opts || {};
    raw = raw || {};
    var nowMs = isStrictNumber(opts.nowMs) ? Number(opts.nowMs)
      : isStrictNumber(raw.nowMs) ? Number(raw.nowMs)
      : isStrictNumber(raw.serverNow) ? Number(raw.serverNow)
      : Date.now();
    var startMs = isStrictNumber(raw.startMs) ? Number(raw.startMs)
      : isStrictNumber(raw.start) ? Number(raw.start)
      : nowMs - 30 * 60000;
    var endMs = isStrictNumber(raw.endMs) ? Number(raw.endMs)
      : isStrictNumber(raw.end) ? Number(raw.end)
      : startMs + 120 * 60000;

    var timeState = computeTimeState(nowMs, startMs, endMs, raw.graceDurationMs || GRACE_DURATION_MS);
    var phase = raw.phase || (timeState.status === "final" ? "final" : timeState.status === "grace" ? "grace" : "in_match");
    var rawTeams = Array.isArray(raw.teams) ? raw.teams : [];
    var plannedRounds = isStrictNumber(raw.plannedRounds) ? Math.max(1, Number(raw.plannedRounds)) : 6;
    var globalCompletedRound = isStrictNumber(raw.completedRound) ? Number(raw.completedRound) : 0;

    // 1차 패스: 각 팀 라운드 평가
    var evaluated = rawTeams.map(function (t, idx) {
      var name = String((t && t.name) || ((idx + 1) + "팀"));
      var goal = isStrictNumber(t && t.goal) && Number(t.goal) > 0 ? Number(t.goal) : 100;
      var rawRounds = Array.isArray(t && t.rounds) ? t.rounds : [];
      var rounds = rawRounds.map(evaluateRound);

      var enteredList = rounds.filter(function (r) { return r.entered; });
      var provisionalRounds = enteredList.filter(function (r) { return r.status === "provisional"; });
      var confirmedRounds = enteredList.filter(function (r) { return r.status === "confirmed"; });
      var timeoutZeroRounds = enteredList.filter(function (r) { return r.status === "timeout_zero"; });
      var explicitPendingInArray = rounds.filter(function (r) { return r.status === "pending"; }).length;

      var enteredCount = enteredList.length;
      if (!rawRounds.length && isStrictNumber(t && t.enteredRounds)) {
        enteredCount = Math.max(0, Number(t.enteredRounds));
      }

      var totalScore = rawRounds.length
        ? enteredList.reduce(function (s, r) { return s + r.score; }, 0)
        : (isStrictNumber(t && t.score) ? Number(t.score) : (isStrictNumber(t && t.total) ? Number(t.total) : 0));
      var totalKills = rawRounds.length
        ? enteredList.reduce(function (s, r) { return s + r.kills; }, 0)
        : (isStrictNumber(t && t.kills) ? Number(t.kills) : 0);
      var totalChickens = rawRounds.length
        ? enteredList.reduce(function (s, r) { return s + (r.chicken ? 1 : 0); }, 0)
        : (isStrictNumber(t && t.chickens) ? Number(t.chickens) : 0);

      // 대기 판 계산: timeout_zero(시간 초과 · 0점)는 이미 처리 완료이므로 절대 대기 판으로 세지 않는다!
      var pendingRounds = 0;
      if (isStrictNumber(t && t.pendingRounds)) {
        pendingRounds = Math.max(0, Math.floor(Number(t.pendingRounds)));
      } else if (explicitPendingInArray > 0) {
        pendingRounds = explicitPendingInArray;
      } else if (isStrictNumber(t && t.playedRounds)) {
        pendingRounds = Math.max(0, Math.floor(Number(t.playedRounds)) - enteredCount);
      } else if (globalCompletedRound > enteredCount) {
        pendingRounds = Math.max(0, globalCompletedRound - enteredCount);
      }

      return {
        name: name,
        teamIndex: isStrictNumber(t && t.teamIndex) ? Number(t.teamIndex) : idx + 1,
        color: teamColorFor(t, idx),
        goal: goal,
        score: totalScore,
        kills: totalKills,
        chickens: totalChickens,
        rounds: rounds,
        enteredList: enteredList,
        enteredRounds: enteredCount,
        pendingRounds: pendingRounds,
        provisionalCount: provisionalRounds.length,
        confirmedCount: confirmedRounds.length,
        timeoutZeroCount: timeoutZeroRounds.length,
        latestEnteredRound: enteredList.length ? enteredList[enteredList.length - 1] : null,
        progressPct: Math.max(0, Math.round((totalScore / goal) * 1000) / 10),
        barPct: Math.max(0, Math.min(100, Math.round((totalScore / goal) * 1000) / 10))
      };
    });

    // 순위 계산: 적힌 판(잠정+확정) 기준! 미입력 대기 판(pendingRounds) 때문에 손해 보지 않음
    var ranked = evaluated.slice().sort(function (a, b) {
      return b.progressPct - a.progressPct || b.score - a.score || b.kills - a.kills || b.chickens - a.chickens || a.teamIndex - b.teamIndex;
    });

    var maxEnteredRounds = ranked.reduce(function (mx, t) { return Math.max(mx, t.enteredRounds); }, 0);
    var remainTimeRatio = Math.max(0, 1 - timeState.elapsedRatio);
    var estRemainingRoundsFromTime = Math.max(1, Math.ceil(remainTimeRatio * plannedRounds));

    var prevByName = (prevState && prevState.byName) || {};
    var prevRanks = (prevState && prevState.ranks) || {};

    // 2차 패스: 순위, 페이스선 비교(적힌 판 기준), 🟡→🟢 확정 깜빡임 감지
    var rankBannerCandidate = null;
    ranked.forEach(function (t, i) {
      t.rank = i + 1;
      t.isFirst = t.rank === 1;
      t.isLast = ranked.length >= 2 && t.rank === ranked.length;
      t.barColor = t.isLast ? LAST_PLACE_BAR_COLOR : t.color;

      // 페이스 비교: 아직 안 적은 판이 있으면 적힌 판 비중까지만 기대 페이스 적용 (늦게 적어도 손해 없음)
      var effectivePacePct = timeState.pacePct;
      if (t.pendingRounds > 0) {
        if (t.enteredRounds === 0) {
          effectivePacePct = 0;
        } else {
          var totalPlayed = t.enteredRounds + t.pendingRounds;
          effectivePacePct = Math.round((timeState.pacePct * (t.enteredRounds / totalPlayed)) * 10) / 10;
        }
      }
      t.effectivePacePct = effectivePacePct;

      var remainingPts = Math.max(0, t.goal - t.score);
      var remainRds = Math.max(1, Math.min(plannedRounds, Math.max(estRemainingRoundsFromTime, plannedRounds - t.enteredRounds)));
      t.ptsPerRoundNeeded = remainingPts > 0 ? Math.ceil(remainingPts / remainRds) : 0;

      if (t.progressPct >= 100) {
        t.paceStatus = "done";
        t.paceLabel = "목표 달성";
      } else if (t.enteredRounds === 0 && t.pendingRounds > 0) {
        t.paceStatus = "waiting";
        t.paceLabel = "집계 대기";
      } else if (t.progressPct >= effectivePacePct) {
        t.paceStatus = "ahead";
        t.paceLabel = "여유";
      } else {
        t.paceStatus = "behind";
        t.paceLabel = "위기 · 판당 +" + t.ptsPerRoundNeeded + "점 필요";
      }

      // 🟡 잠정 → 🟢 확정 전환 감지 & 깜빡임(flash) 트리거 (q_1797162)
      var prev = prevByName[t.name] || null;
      var newlyConfirmed = null;
      if (prev && Array.isArray(prev.rounds)) {
        var prevRoundBySeq = {};
        prev.rounds.forEach(function (pr) { prevRoundBySeq[pr.seq] = pr; });
        t.rounds.forEach(function (cr) {
          var pr = prevRoundBySeq[cr.seq];
          if (pr && pr.status === "provisional" && cr.status === "confirmed") {
            var delta = cr.score - pr.score;
            newlyConfirmed = {
              seq: cr.seq,
              prevScore: pr.score,
              newScore: cr.score,
              delta: delta,
              botExcludedDelta: cr.botExcludedDelta || delta
            };
          }
        });
      }

      if (newlyConfirmed) {
        var d = newlyConfirmed.botExcludedDelta;
        t.confirmFlash = true;
        t.confirmFlashJustTriggered = true;
        t.confirmFlashExpiresAt = nowMs + CONFIRM_FLASH_DURATION_MS;
        t.confirmFlashDelta = d;
        t.confirmFlashNote = d < 0
          ? ("🟢 확정 · 봇 제외 " + d + "점")
          : d > 0
            ? ("🟢 확정 (+" + d + "점)")
            : "🟢 확정";
      } else if (prev && prev.confirmFlash && prev.confirmFlashExpiresAt > nowMs) {
        t.confirmFlash = true;
        t.confirmFlashJustTriggered = false;
        t.confirmFlashExpiresAt = prev.confirmFlashExpiresAt;
        t.confirmFlashDelta = prev.confirmFlashDelta;
        t.confirmFlashNote = prev.confirmFlashNote;
      } else {
        t.confirmFlash = false;
        t.confirmFlashJustTriggered = false;
        t.confirmFlashExpiresAt = 0;
        t.confirmFlashDelta = 0;
        t.confirmFlashNote = "";
      }

      // 순위 상승 감지 -> 「○○팀 N위 탈환」 3초 띠
      var prevRank = prevRanks[t.name];
      t.prevRank = prevRank || null;
      if (prevRank != null && t.rank < prevRank) {
        if (!rankBannerCandidate || t.rank < rankBannerCandidate.rank) {
          rankBannerCandidate = {
            team: t.name,
            rank: t.rank,
            prevRank: prevRank,
            text: t.name + " " + t.rank + "위 탈환",
            startedAt: nowMs,
            expiresAt: nowMs + RANK_BANNER_DURATION_MS
          };
        }
      }
    });

    // 순위 띠 3초 유지/만료 처리
    var rankBanner = null;
    if (rankBannerCandidate) {
      rankBanner = rankBannerCandidate;
    } else if (prevState && prevState.rankBanner && prevState.rankBanner.expiresAt > nowMs) {
      rankBanner = prevState.rankBanner;
    }

    // 🔥 최근 판 핫한 사람 & 💤 2판 연속 기여 0 집계 (외부 주입 필드도 Number.isFinite 정규화)
    var hotPlayer = null;
    if (raw.hotPlayer && typeof raw.hotPlayer === "object") {
      var hpNick = String(raw.hotPlayer.nick || raw.hotPlayer.discordNick || raw.hotPlayer.ign || "").trim();
      if (hpNick) {
        var hpKillsRaw = Number(raw.hotPlayer.kills);
        var hpDmgRaw = Number(raw.hotPlayer.damage);
        var hpKills = isStrictNumber(raw.hotPlayer.kills) && Number.isFinite(hpKillsRaw) ? Math.max(0, Math.round(hpKillsRaw)) : 0;
        var hpDmg = isStrictNumber(raw.hotPlayer.damage) && Number.isFinite(hpDmgRaw) ? Math.max(0, Math.round(hpDmgRaw)) : 0;
        hotPlayer = {
          nick: hpNick,
          team: String(raw.hotPlayer.team || "").trim(),
          kills: hpKills,
          damage: hpDmg,
          impact: hpKills + Math.floor(hpDmg / 100)
        };
      }
    }
    if (!hotPlayer) {
      var latestSeq = 0;
      ranked.forEach(function (t) {
        t.enteredList.forEach(function (r) {
          if (r.status !== "timeout_zero" && r.seq > latestSeq) latestSeq = r.seq;
        });
      });
      var best = null;
      ranked.forEach(function (t) {
        t.enteredList.forEach(function (r) {
          if (r.status === "timeout_zero") return;
          if (latestSeq > 0 && r.seq !== latestSeq) return;
          (r.players || []).forEach(function (p) {
            if (!p || !p.nick) return;
            var k = isStrictNumber(p.kills) && Number.isFinite(Number(p.kills)) ? Math.max(0, Math.round(Number(p.kills))) : 0;
            var d = isStrictNumber(p.damage) && Number.isFinite(Number(p.damage)) ? Math.max(0, Math.round(Number(p.damage))) : 0;
            if (k <= 0 && d < 100) return;
            var impact = k + Math.floor(d / 100);
            if (!best || impact > best.impact || (impact === best.impact && (k > best.kills || (k === best.kills && d > best.damage)))) {
              best = { nick: String(p.nick).trim(), team: t.name, kills: k, damage: d, impact: impact };
            }
          });
        });
      });
      hotPlayer = best;
    }

    var coldPlayers = null;
    if (Array.isArray(raw.coldPlayers)) {
      coldPlayers = raw.coldPlayers.map(function (c) {
        if (typeof c === "string") {
          var sNick = c.trim();
          return sNick ? { nick: sNick, team: "", streak: 2 } : null;
        }
        if (!c || typeof c !== "object") return null;
        var cNick = String(c.nick || c.discordNick || c.ign || "").trim();
        if (!cNick) return null;
        var stNum = isStrictNumber(c.streak) && Number.isFinite(Number(c.streak)) ? Math.max(1, Math.round(Number(c.streak))) : 2;
        return { nick: cNick, team: String(c.team || "").trim(), streak: stNum };
      }).filter(Boolean);
    }
    if (!coldPlayers) {
      var byNick = {};
      ranked.forEach(function (t) {
        t.enteredList.forEach(function (r) {
          if (r.status === "timeout_zero") return;
          (r.players || []).forEach(function (p) {
            if (!p || !p.nick) return;
            if (!isStrictNumber(p.kills) || !isStrictNumber(p.damage)) return;
            var key = p.nick.toLowerCase();
            if (!byNick[key]) byNick[key] = { nick: p.nick, team: t.name, seqs: [] };
            byNick[key].seqs.push({ seq: r.seq, zero: p.zeroContrib });
          });
        });
      });
      coldPlayers = [];
      Object.keys(byNick).forEach(function (k) {
        var entry = byNick[k];
        entry.seqs.sort(function (a, b) { return a.seq - b.seq; });
        if (entry.seqs.length >= 2) {
          var last2 = entry.seqs.slice(-2);
          if (last2[0].zero && last2[1].zero) {
            coldPlayers.push({ nick: entry.nick, team: entry.team, streak: 2 });
          }
        }
      });
    }

    var byName = {};
    var ranks = {};
    ranked.forEach(function (t) {
      byName[t.name] = t;
      ranks[t.name] = t.rank;
    });

    var unregisteredNicks = Array.isArray(raw.unregisteredNicks)
      ? raw.unregisteredNicks.map(function (n) { return String(n || "").trim(); }).filter(Boolean)
      : [];

    var nextState = {
      title: raw.title || "GmI 킬내기 경주",
      roundLabel: raw.roundLabel || "",
      phase: phase,
      nowMs: nowMs,
      startMs: startMs,
      endMs: endMs,
      timeState: timeState,
      pacePct: timeState.pacePct,
      teams: ranked,
      byName: byName,
      ranks: ranks,
      maxEnteredRounds: maxEnteredRounds,
      hotPlayer: hotPlayer,
      coldPlayers: coldPlayers,
      unregisteredNicks: unregisteredNicks,
      rankBanner: rankBanner,
      inputRuleCopy: INPUT_RULE_COPY,
      prizePolicy: PRIZE_POLICY,
      tickSeed: (prevState && prevState.tickSeed ? prevState.tickSeed : 0) + 1,
      lastYubiseoAt: prevState && isStrictNumber(prevState.lastYubiseoAt) ? prevState.lastYubiseoAt : -Infinity,
      yubiseoEvent: null,
      activeYubiseo: null
    };

    var yEvt = evaluateYubiseoTrigger(nextState, prevState, opts);
    if (yEvt) {
      nextState.yubiseoEvent = yEvt;
      nextState.activeYubiseo = yEvt;
      nextState.lastYubiseoAt = nowMs;
    } else if (prevState && prevState.activeYubiseo && prevState.activeYubiseo.expiresAt > nowMs && !isInMatchPhase(phase)) {
      nextState.activeYubiseo = prevState.activeYubiseo;
    }

    return nextState;
  }

  /* ── Google Sheets gviz/JSON 폴백 파서 (`킬내기 v5` 탭) ── */

  function extractSheetId(urlOrId) {
    var s = String(urlOrId || "").trim();
    if (!s) return "";
    var m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,80})/.exec(s);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{20,80}$/.test(s)) return s;
    return "";
  }

  function buildGvizUrl(sheetUrlOrId, sheetName) {
    var id = extractSheetId(sheetUrlOrId);
    if (!id) return "";
    var tab = sheetName || "킬내기 v5";
    return "https://docs.google.com/spreadsheets/d/" + encodeURIComponent(id) + "/gviz/tq?tqx=out:json&sheet=" + encodeURIComponent(tab);
  }

  function parseGvizResponse(rawText) {
    if (!rawText || typeof rawText !== "string") return null;
    var m = /google\.visualization\.Query\.setResponse\(([\s\S]*?)\)\s*;?\s*$/.exec(rawText.trim());
    var jsonStr = m ? m[1] : rawText.trim();
    var parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      return null;
    }
    var table = parsed && parsed.table;
    if (!table || !Array.isArray(table.cols) || !Array.isArray(table.rows)) return null;

    var cols = table.cols.map(function (c) { return String((c && (c.label || c.id)) || "").trim().toLowerCase(); });
    var colIdx = function (re) {
      for (var i = 0; i < cols.length; i++) {
        if (re.test(cols[i])) return i;
      }
      return -1;
    };
    var iTeam = colIdx(/팀|team/);
    var iGoal = colIdx(/목표|goal/);
    var iScore = colIdx(/총점|점수|score|total/);
    var iPending = colIdx(/대기|pending/);
    var iEntered = colIdx(/판수|entered|rounds/);
    var iStatus = colIdx(/상태|status/);
    if (iTeam < 0) return null;

    var valAt = function (row, idx) {
      if (idx < 0 || !row || !Array.isArray(row.c) || !row.c[idx]) return null;
      return row.c[idx].v != null ? row.c[idx].v : row.c[idx].f;
    };

    var teams = [];
    table.rows.forEach(function (row, idx) {
      var name = String(valAt(row, iTeam) || "").trim();
      if (!name) return;
      var goal = isStrictNumber(valAt(row, iGoal)) ? Number(valAt(row, iGoal)) : 100;
      var score = isStrictNumber(valAt(row, iScore)) ? Number(valAt(row, iScore)) : 0;
      var pending = isStrictNumber(valAt(row, iPending)) ? Number(valAt(row, iPending)) : 0;
      var entered = isStrictNumber(valAt(row, iEntered)) ? Number(valAt(row, iEntered)) : (score !== 0 ? 1 : 0);
      var st = String(valAt(row, iStatus) || "").trim();
      teams.push({
        name: name,
        teamIndex: idx + 1,
        goal: goal,
        score: score,
        enteredRounds: entered,
        pendingRounds: pending,
        rounds: entered > 0 ? [{ seq: entered, status: /확정|confirmed|🟢/.test(st) ? "confirmed" : "provisional", score: score }] : []
      });
    });

    return teams.length ? { title: "GmI 킬내기 v5", teams: teams, phase: "in_match" } : null;
  }

  /* ── 9회 시연 데모 타임라인 (?obs=1&demo=round9 · 30~60초 녹화용) ── */

  function getRound9DemoTimeline(baseStartMs) {
    var start = isStrictNumber(baseStartMs) ? Number(baseStartMs) : Date.UTC(2026, 11, 13, 11, 0, 0); // 20:00 KST
    var end = start + 120 * 60000; // 22:00 KST
    var atMin = function (m) { return start + m * 60000; };

    return [
      {
        label: "1단계 · 초반 교전 중 (in_match · 유비서 무발화 · 3팀 1판 대기)",
        nowMs: atMin(25),
        startMs: start,
        endMs: end,
        phase: "in_match",
        title: "GmI 킬내기 9회",
        roundLabel: "1~2판 진행 중",
        teams: [
          {
            name: "1팀", teamIndex: 1, goal: 120,
            rounds: [
              { seq: 1, status: "confirmed", chicken: true, players: [
                { discordNick: "이무리", tier: 1, kills: 6, damage: 720 },
                { discordNick: "동주", tier: 3, kills: 4, damage: 510 },
                { discordNick: "강호", tier: 5, kills: 2, damage: 290 },
                { discordNick: "세빈", tier: 7, kills: 1, damage: 180 }
              ] }
            ]
          },
          {
            name: "2팀", teamIndex: 2, goal: 112,
            rounds: [
              { seq: 1, status: "confirmed", chicken: false, players: [
                { discordNick: "하늘", tier: 2, kills: 5, damage: 640 },
                { discordNick: "민수", tier: 4, kills: 3, damage: 390 },
                { discordNick: "지훈", tier: 6, kills: 2, damage: 240 },
                { discordNick: "다은", tier: 8, kills: 1, damage: 150 }
              ] }
            ]
          },
          {
            name: "3팀", teamIndex: 3, goal: 108, pendingRounds: 1,
            rounds: []
          },
          {
            name: "4팀", teamIndex: 4, goal: 104,
            rounds: [
              { seq: 1, status: "confirmed", chicken: false, players: [
                { discordNick: "태양", tier: 2, kills: 3, damage: 340 },
                { discordNick: "준영", tier: 4, kills: 2, damage: 260 },
                { discordNick: "서연", tier: 6, kills: 0, damage: 60 },
                { discordNick: "우진", tier: 8, kills: 1, damage: 130 }
              ] }
            ]
          }
        ]
      },
      {
        label: "2단계 · 2판 종료 손입력(🟡 잠정) 즉시 반영",
        nowMs: atMin(42),
        startMs: start,
        endMs: end,
        phase: "post_round",
        title: "GmI 킬내기 9회",
        roundLabel: "2판 손입력(🟡 잠정)",
        teams: [
          {
            name: "1팀", teamIndex: 1, goal: 120,
            rounds: [
              { seq: 1, status: "confirmed", score: 38, kills: 13, damage: 1700, chicken: true },
              { seq: 2, status: "provisional", score: 21, kills: 12, damage: 950, chicken: false, players: [
                { discordNick: "이무리", tier: 1, kills: 5, damage: 460 },
                { discordNick: "동주", tier: 3, kills: 4, damage: 310 },
                { discordNick: "강호", tier: 5, kills: 2, damage: 130 },
                { discordNick: "세빈", tier: 7, kills: 1, damage: 50 }
              ] }
            ]
          },
          {
            name: "2팀", teamIndex: 2, goal: 112,
            rounds: [
              { seq: 1, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 2, status: "provisional", score: 30, kills: 12, damage: 1050, chicken: true, players: [
                { discordNick: "하늘", tier: 2, kills: 7, damage: 810 },
                { discordNick: "민수", tier: 4, kills: 3, damage: 140 },
                { discordNick: "지훈", tier: 6, kills: 1, damage: 60 },
                { discordNick: "다은", tier: 8, kills: 1, damage: 40 }
              ] }
            ]
          },
          {
            name: "3팀", teamIndex: 3, goal: 108, pendingRounds: 1,
            rounds: [
              { seq: 1, status: "confirmed", score: 27, kills: 10, damage: 1200, chicken: false }
            ]
          },
          {
            name: "4팀", teamIndex: 4, goal: 104,
            rounds: [
              { seq: 1, status: "confirmed", score: 11, kills: 6, damage: 790, chicken: false, players: [
                { discordNick: "서연", tier: 6, kills: 0, damage: 60 }
              ] },
              { seq: 2, status: "provisional", score: 7, kills: 4, damage: 520, chicken: false, players: [
                { discordNick: "태양", tier: 2, kills: 3, damage: 320 },
                { discordNick: "준영", tier: 4, kills: 1, damage: 160 },
                { discordNick: "서연", tier: 6, kills: 0, damage: 40 },
                { discordNick: "우진", tier: 8, kills: 0, damage: 0 }
              ] }
            ]
          }
        ]
      },
      {
        label: "3단계 · 2분 뒤 봇 집계 확정(🟢 자동 덮어쓰기 · 봇 제외 -3점 깜빡임 + 2팀 1위 탈환 3초 띠 + 유비서)",
        nowMs: atMin(44),
        startMs: start,
        endMs: end,
        phase: "post_round",
        title: "GmI 킬내기 9회",
        roundLabel: "2판 봇 확정(🟢)",
        teams: [
          {
            name: "1팀", teamIndex: 1, goal: 120,
            rounds: [
              { seq: 1, status: "confirmed", score: 38, kills: 13, damage: 1700, chicken: true },
              { seq: 2, status: "confirmed", score: 18, provisionalScore: 21, botExcludedDelta: -3, kills: 10, damage: 820, chicken: false, players: [
                { discordNick: "이무리", tier: 1, kills: 4, damage: 410 },
                { discordNick: "동주", tier: 3, kills: 3, damage: 250 },
                { discordNick: "강호", tier: 5, kills: 2, damage: 110 },
                { discordNick: "세빈", tier: 7, kills: 1, damage: 50 }
              ] }
            ]
          },
          {
            name: "2팀", teamIndex: 2, goal: 112,
            rounds: [
              { seq: 1, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 2, status: "confirmed", score: 30, provisionalScore: 30, botExcludedDelta: 0, kills: 12, damage: 1050, chicken: true, players: [
                { discordNick: "하늘", tier: 2, kills: 7, damage: 810 },
                { discordNick: "민수", tier: 4, kills: 3, damage: 140 },
                { discordNick: "지훈", tier: 6, kills: 1, damage: 60 },
                { discordNick: "다은", tier: 8, kills: 1, damage: 40 }
              ] }
            ]
          },
          {
            name: "3팀", teamIndex: 3, goal: 108,
            rounds: [
              { seq: 1, status: "confirmed", score: 27, kills: 10, damage: 1200, chicken: false },
              { seq: 2, status: "confirmed", score: 22, kills: 11, damage: 1140, chicken: false }
            ]
          },
          {
            name: "4팀", teamIndex: 4, goal: 104,
            rounds: [
              { seq: 1, status: "confirmed", score: 11, kills: 6, damage: 790, chicken: false, players: [
                { discordNick: "서연", tier: 6, kills: 0, damage: 60 }
              ] },
              { seq: 2, status: "confirmed", score: 7, kills: 4, damage: 520, chicken: false, players: [
                { discordNick: "태양", tier: 2, kills: 3, damage: 320 },
                { discordNick: "준영", tier: 4, kills: 1, damage: 160 },
                { discordNick: "서연", tier: 6, kills: 0, damage: 40 },
                { discordNick: "우진", tier: 8, kills: 0, damage: 0 }
              ] }
            ]
          }
        ]
      },
      {
        label: "4단계 · 후반전 치열한 선두 다툼 + 시간 초과 0점 판 처리",
        nowMs: atMin(92),
        startMs: start,
        endMs: end,
        phase: "post_round",
        title: "GmI 킬내기 9회",
        roundLabel: "4판 완료",
        teams: [
          {
            name: "1팀", teamIndex: 1, goal: 120,
            rounds: [
              { seq: 1, status: "confirmed", score: 38, kills: 13, damage: 1700, chicken: true },
              { seq: 2, status: "confirmed", score: 18, kills: 10, damage: 820, chicken: false },
              { seq: 3, status: "confirmed", score: 29, kills: 14, damage: 1520, chicken: false },
              { seq: 4, status: "confirmed", score: 24, kills: 11, damage: 1310, chicken: false, players: [
                { discordNick: "이무리", tier: 1, kills: 6, damage: 740 },
                { discordNick: "동주", tier: 3, kills: 3, damage: 340 },
                { discordNick: "강호", tier: 5, kills: 1, damage: 130 },
                { discordNick: "세빈", tier: 7, kills: 1, damage: 100 }
              ] }
            ]
          },
          {
            name: "2팀", teamIndex: 2, goal: 112,
            rounds: [
              { seq: 1, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 2, status: "confirmed", score: 30, kills: 12, damage: 1050, chicken: true },
              { seq: 3, status: "confirmed", score: 26, kills: 12, damage: 1400, chicken: false },
              { seq: 4, status: "confirmed", score: 21, kills: 10, damage: 1120, chicken: false }
            ]
          },
          {
            name: "3팀", teamIndex: 3, goal: 108,
            rounds: [
              { seq: 1, status: "confirmed", score: 27, kills: 10, damage: 1200, chicken: false },
              { seq: 2, status: "confirmed", score: 22, kills: 11, damage: 1140, chicken: false },
              { seq: 3, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 4, status: "timeout_zero", note: "시간 초과 · 0점" }
            ]
          },
          {
            name: "4팀", teamIndex: 4, goal: 104,
            rounds: [
              { seq: 1, status: "confirmed", score: 11, kills: 6, damage: 790, chicken: false },
              { seq: 2, status: "confirmed", score: 7, kills: 4, damage: 520, chicken: false },
              { seq: 3, status: "confirmed", score: 19, kills: 9, damage: 1040, chicken: false },
              { seq: 4, status: "confirmed", score: 14, kills: 7, damage: 730, chicken: false }
            ]
          }
        ]
      },
      {
        label: "5단계 · 22:00 종료 → 5분 마지막 판 입력 유예 (22:00~22:05)",
        nowMs: atMin(122),
        startMs: start,
        endMs: end,
        phase: "grace",
        title: "GmI 킬내기 9회",
        roundLabel: "22:00~22:05 입력 유예",
        teams: [
          {
            name: "1팀", teamIndex: 1, goal: 120,
            rounds: [
              { seq: 1, status: "confirmed", score: 38, kills: 13, damage: 1700, chicken: true },
              { seq: 2, status: "confirmed", score: 18, kills: 10, damage: 820, chicken: false },
              { seq: 3, status: "confirmed", score: 29, kills: 14, damage: 1520, chicken: false },
              { seq: 4, status: "confirmed", score: 24, kills: 11, damage: 1310, chicken: false },
              { seq: 5, status: "provisional", score: 16, kills: 8, damage: 840, chicken: false }
            ]
          },
          {
            name: "2팀", teamIndex: 2, goal: 112,
            rounds: [
              { seq: 1, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 2, status: "confirmed", score: 30, kills: 12, damage: 1050, chicken: true },
              { seq: 3, status: "confirmed", score: 26, kills: 12, damage: 1400, chicken: false },
              { seq: 4, status: "confirmed", score: 21, kills: 10, damage: 1120, chicken: false },
              { seq: 5, status: "confirmed", score: 14, kills: 7, damage: 720, chicken: false }
            ]
          },
          {
            name: "3팀", teamIndex: 3, goal: 108, pendingRounds: 1,
            rounds: [
              { seq: 1, status: "confirmed", score: 27, kills: 10, damage: 1200, chicken: false },
              { seq: 2, status: "confirmed", score: 22, kills: 11, damage: 1140, chicken: false },
              { seq: 3, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 4, status: "timeout_zero", note: "시간 초과 · 0점" }
            ]
          },
          {
            name: "4팀", teamIndex: 4, goal: 104,
            rounds: [
              { seq: 1, status: "confirmed", score: 11, kills: 6, damage: 790, chicken: false },
              { seq: 2, status: "confirmed", score: 7, kills: 4, damage: 520, chicken: false },
              { seq: 3, status: "confirmed", score: 19, kills: 9, damage: 1040, chicken: false },
              { seq: 4, status: "confirmed", score: 14, kills: 7, damage: 730, chicken: false },
              { seq: 5, status: "confirmed", score: 18, kills: 9, damage: 920, chicken: false }
            ]
          }
        ]
      },
      {
        label: "6단계 · 22:05 이후 최종 결과 확정",
        nowMs: atMin(126),
        startMs: start,
        endMs: end,
        phase: "final",
        title: "GmI 킬내기 9회",
        roundLabel: "최종 결과 확정",
        teams: [
          {
            name: "1팀", teamIndex: 1, goal: 120,
            rounds: [
              { seq: 1, status: "confirmed", score: 38, kills: 13, damage: 1700, chicken: true },
              { seq: 2, status: "confirmed", score: 18, kills: 10, damage: 820, chicken: false },
              { seq: 3, status: "confirmed", score: 29, kills: 14, damage: 1520, chicken: false },
              { seq: 4, status: "confirmed", score: 24, kills: 11, damage: 1310, chicken: false },
              { seq: 5, status: "confirmed", score: 15, provisionalScore: 16, botExcludedDelta: -1, kills: 7, damage: 810, chicken: false }
            ]
          },
          {
            name: "2팀", teamIndex: 2, goal: 112,
            rounds: [
              { seq: 1, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 2, status: "confirmed", score: 30, kills: 12, damage: 1050, chicken: true },
              { seq: 3, status: "confirmed", score: 26, kills: 12, damage: 1400, chicken: false },
              { seq: 4, status: "confirmed", score: 21, kills: 10, damage: 1120, chicken: false },
              { seq: 5, status: "confirmed", score: 14, kills: 7, damage: 720, chicken: false }
            ]
          },
          {
            name: "3팀", teamIndex: 3, goal: 108,
            rounds: [
              { seq: 1, status: "confirmed", score: 27, kills: 10, damage: 1200, chicken: false },
              { seq: 2, status: "confirmed", score: 22, kills: 11, damage: 1140, chicken: false },
              { seq: 3, status: "confirmed", score: 25, kills: 11, damage: 1420, chicken: false },
              { seq: 4, status: "timeout_zero", note: "시간 초과 · 0점" },
              { seq: 5, status: "confirmed", score: 19, kills: 9, damage: 1020, chicken: false }
            ]
          },
          {
            name: "4팀", teamIndex: 4, goal: 104,
            rounds: [
              { seq: 1, status: "confirmed", score: 11, kills: 6, damage: 790, chicken: false },
              { seq: 2, status: "confirmed", score: 7, kills: 4, damage: 520, chicken: false },
              { seq: 3, status: "confirmed", score: 19, kills: 9, damage: 1040, chicken: false },
              { seq: 4, status: "confirmed", score: 14, kills: 7, damage: 730, chicken: false },
              { seq: 5, status: "confirmed", score: 18, kills: 9, damage: 920, chicken: false }
            ]
          }
        ]
      }
    ];
  }

  return {
    TIER_DEATH_PENALTY: TIER_DEATH_PENALTY,
    TIER_ALLOT: TIER_ALLOT,
    PRIZE_POLICY: PRIZE_POLICY,
    GMI_TEAM_COLORS: GMI_TEAM_COLORS,
    LAST_PLACE_BAR_COLOR: LAST_PLACE_BAR_COLOR,
    AHEAD_COLOR: AHEAD_COLOR,
    WAIT_COLOR: WAIT_COLOR,
    POLL_INTERVAL_MS: POLL_INTERVAL_MS,
    GRACE_DURATION_MS: GRACE_DURATION_MS,
    RANK_BANNER_DURATION_MS: RANK_BANNER_DURATION_MS,
    CONFIRM_FLASH_DURATION_MS: CONFIRM_FLASH_DURATION_MS,
    YUBISEO_COOLDOWN_MS: YUBISEO_COOLDOWN_MS,
    YUBISEO_DISPLAY_MS: YUBISEO_DISPLAY_MS,
    LEAVE_OR_LATE_REVIVE_PENALTY: LEAVE_OR_LATE_REVIVE_PENALTY,
    INPUT_RULE_COPY: INPUT_RULE_COPY,
    YUBISEO_LINES: YUBISEO_LINES,
    IN_MATCH_PHASES: IN_MATCH_PHASES,
    isInMatchPhase: isInMatchPhase,
    isStrictNumber: isStrictNumber,
    normalizeTierKey: normalizeTierKey,
    deathPenaltyForTier: deathPenaltyForTier,
    allotForTier: allotForTier,
    teamColorFor: teamColorFor,
    isPlacementProvisional: isPlacementProvisional,
    isZeroContribution: isZeroContribution,
    calcZeroContribDeathPenalty: calcZeroContribDeathPenalty,
    normalizeRoundStatus: normalizeRoundStatus,
    evaluateRound: evaluateRound,
    computeTimeState: computeTimeState,
    evaluateYubiseoTrigger: evaluateYubiseoTrigger,
    computeRaceSnapshot: computeRaceSnapshot,
    extractSheetId: extractSheetId,
    buildGvizUrl: buildGvizUrl,
    parseGvizResponse: parseGvizResponse,
    getRound9DemoTimeline: getRound9DemoTimeline
  };
});
