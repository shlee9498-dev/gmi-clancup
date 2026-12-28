"use strict";
// 브라우저 검사. 단위 테스트와 달리 Playwright가 필요해서 .test 이름을 쓰지 않는다
// PW=<playwright 경로> node tests/pubg-mbti.e2e.cjs <주소> <chrome|webkit> <가로x세로> <flow|sweep|offline|viral> [스크린샷 폴더]
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const pw = require(process.env.PW || "playwright");
const [url, engine, size, mode, out] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
const mobile = width < 600;
const BAD = /[\u00b7\u2022\u30fb\u318d\u2219]|회비|무료|조건 ?없|서바이버|(?<![\d.])[36]0 ?초|\b1 ?분|문항|\b\d+\s*\/\s*\d+\b|총 \d+ ?(?:문항|개|문제)|질문/;

// 0.13초(대상혁 반응속도)는 허용, 소요시간 힌트는 그대로 금지
assert.doesNotMatch("0.13초(130ms)", BAD); for (const w of ["30초", "30초!", "1분", "18문항", "1/18"]) assert.match(w, BAD);

(async () => {
  const browser = engine === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ channel: "chrome" });
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1, acceptDownloads: true });
  if (engine === "chrome") await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage(), errors = [];
  // 순위 서버는 흉내만 낸다. 실서버 표에 검사 기록을 남기지 않으려고 요청이 밖으로 나가지 않는다
  const crowd = { total: 9, limit: false }, stats = () => ({ overall_total: crowd.total, min_threshold: 10, groups: crowd.total < 10 ? [] : [["10s", 3, 182], ["20s", 4, 195], ["30s", 1284, 212], ["40p", 0, null]].map(([age_group, count, avg_ms]) => ({ age_group, count, avg_ms })) });
  // 서열방 서버 흉내: 같은 사람은 한 줄, 빠른 순서
  const rooms = { M8K4: [["1선돌격대장", 171, "CABK-B", "늑대"], ["<b>연막</b>", 203, "", ""], ["운전은내가최고임진짜로", 288, "FSIR-A", "카피바라"]].map(([nickname, avg_ms, mbti_code, mascot], i) => ({ sid: "x" + i, nickname, avg_ms, mbti_code, mascot })) }, joins = [];
  const squad = (name, b) => {
    const code = name === "create_squad_room" ? "Q7WD" : b.p_room_code;
    if (name === "create_squad_room") rooms[code] = [];
    const list = rooms[code] || [];
    if (name !== "get_squad_room") { joins.push([name, b]); const i = list.findIndex((e) => e.sid === b.p_session_id); if (i >= 0) list.splice(i, 1); list.push({ sid: b.p_session_id, nickname: b.p_nickname, avg_ms: Math.round((b.p_t1 + b.p_t2 + b.p_t3) / 3), mbti_code: b.p_mbti_code, mascot: b.p_mascot }); }
    const entries = list.slice().sort((p, q) => p.avg_ms - q.avg_ms).map(({ sid, ...e }, i) => ({ rank: i + 1, ...e, is_me: sid === b.p_session_id }));
    return { room_code: code, exists: entries.length > 0, total: entries.length, my_rank: (entries.find((e) => e.is_me) || {}).rank || null, entries };
  };
  if (mode !== "offline") await page.route("**/rest/v1/rpc/**", (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*, authorization, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    if (r.request().url().endsWith("/get_pubg_mbti_age_stats")) return r.fulfill({ status: 200, headers, json: stats() });
    if (crowd.limit) return r.fulfill({ status: 429, headers, json: { code: "PT429", message: "rate_limited", details: null, hint: null } });
    const b = r.request().postDataJSON(), name = r.request().url().split("/").pop();
    if (/squad_room$/.test(name)) return r.fulfill({ status: 200, headers, json: squad(name, b) });
    return r.fulfill({ status: 200, headers, json: { age_group: b.p_age_group, avg_ms: Math.round((b.p_t1 + b.p_t2 + b.p_t3) / 3), rank: 14, age_total: 1284, top_percent: 1.1, age_stats: stats() } });
  });
  // 순위 서버를 끊는 검사에서는 브라우저가 남기는 연결 실패 기록만 빼고 본다
  if (mode === "offline") { await page.route("**/rest/v1/rpc/**", (r) => r.abort()); await page.addInitScript(() => { Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } }); }); }
  page.on("console", (m) => m.type() === "error" && !(crowd.limit && /429/.test(m.text())) && !(mode === "offline" && /Failed to load resource|rpc/.test(m.text() + m.location().url)) && errors.push("console " + m.text()));
  page.on("pageerror", (e) => errors.push("page " + e.message));
  page.on("response", (r) => r.status() >= 400 && !(crowd.limit && r.status() === 429) && errors.push(r.status() + " " + r.url()));
  const shot = (n) => out && page.screenshot({ path: path.join(out, `${n}_${engine}_${size}.png`), fullPage: n === "result" });
  const fit = async (n) => {
    const r = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.body.innerText + [...document.querySelectorAll("[aria-label],[alt]")].map((e) => e.getAttribute("aria-label") || e.alt).join("\n") + document.title]);
    assert.ok(r[0] <= r[1], `${n} overflow ${r[0]} > ${r[1]}`); assert.doesNotMatch(r[2], BAD, n);
  };
  assert.equal((await page.goto(url, { waitUntil: "networkidle" })).status(), 200);
  const report = { engine, size, mode };

  if (mode === "sweep") {
    const all = await page.evaluate(async (bad) => {
      const BAD = new RegExp(bad), fails = [], bottoms = [], photos = new Set(), pets = new Set(), duos = new Set(), W = innerWidth;
      const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
      show("result");
      let n = 0;
      const RANKS = [null, { age_group: "20s", rank: 9643, age_total: 12480, top_percent: 77.3 }, { age_group: "40p", rank: 119643, age_total: 1112480, top_percent: 10.8 }, { age_group: "30s", rank: 1, age_total: 3, top_percent: 33.3 }];
      for (const code of Object.keys(D.types)) for (const sub of ["A", "B"]) {
        const id = code + sub, order = KEYS.map((_, i) => KEYS[(i + n) % 6]), radar = {};
        order.forEach((k, i) => { radar[k] = [98, 88, 71, 60, 44, 25][i]; });
        S.avg = [98, 168, 252, 1234][n++ % 4]; S.res = { code, sub, radar, order }; S.rank = RANKS[1]; paint();
        const im = await photo(code), pet = await mascot(code); await mascot(D.types[code].bestMatch); await cardFonts(); await new Promise((r) => setTimeout(r, 0));
        const el = document.querySelector("#p-face img");
        if (!im || !el || !el.naturalWidth) fails.push(id + " photo"); else photos.add(el.src);
        const me = document.querySelector("#r-mas img"), duo = document.querySelector("#d-mas img");
        if (!me || !me.naturalWidth || !me.src.endsWith("/" + code.toLowerCase() + ".png")) fails.push(id + " mascot"); else pets.add(me.src);
        if (!duo || !duo.naturalWidth || !duo.src.endsWith("/" + D.types[code].bestMatch.toLowerCase() + ".png")) fails.push(id + " duo"); else duos.add(duo.src);
        const low = Math.min(...Object.values(radar)), lk = KEYS.find((k) => radar[k] === low);
        if (document.getElementById("c-mri-h").textContent !== "내 최약점 '" + axisOf(lk).label + " " + low + "점', 이무리 1:1 정밀 진단으로 바로 끌어올리기") fails.push(id + " weak line");
        if (document.documentElement.scrollWidth > W) fails.push(id + " page overflow");
        for (const e of document.querySelectorAll("#s-result *")) { const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1)) { fails.push(id + " clipped " + e.id + e.className); break; } }
        const txt = document.getElementById("s-result").innerText;
        if (BAD.test(txt)) fails.push(id + " copy " + txt.match(BAD)[0]);
        for (const need of ["20대 중 9,643위 (총 12,480명, 상위 77.3%)", code + "-" + sub, D.types[code].title, D.types[code]["subtype" + sub], proOf(code).id, ANIMAL[code] + "형"]) if (!txt.includes(need)) fails.push(id + " missing " + need);
        for (const pic of [im, null]) for (const k of RANKS) for (const [ms, ti] of [[130, 0], [168, 1], [270, 2], [1234, 2], [200, 2], [290, 0]]) {
          S.rank = k; S.avg = ms; S.taunt = TAUNTS[ti]; const c = drawCard(pic, pet), tag = id + (pic ? "" : " badge") + " rank" + RANKS.indexOf(k) + " " + ms;
          if (k && !(c.boxes.some((b) => b.s === rankBig(k)) && c.boxes.some((b) => b.s === rankSub(k)))) fails.push(tag + " no rank");
          for (const need of [ageLine(ms), reflex(ms).roast, "“" + TAUNTS[ti].label + "”"]) if (!c.boxes.some((b) => b.s === need)) fails.push(tag + " no " + need);
          bottoms.push(Math.round(c.bottom));
          if (c.width !== 1080 || c.height !== 1920) fails.push(tag + " size");
          if (c.bottom > c.limit - 24) fails.push(tag + " bottom " + c.bottom);
          c.boxes.forEach((a, i) => {
            if (a.l < 20 || a.r > 1060) fails.push(tag + " edge " + a.s);
            if (BAD.test(a.s)) fails.push(tag + " copy " + a.s);
            c.boxes.slice(i + 1).forEach((b) => { if (hit(a, b)) fails.push(tag + " overlap " + a.s + " | " + b.s); });
          });
        }
      }
      return { n, fails, photos: photos.size, mascots: pets.size, duos: duos.size, maxBottom: Math.max(...bottoms), font: document.fonts.check('900 40px "Pretendard Variable"', "반응"), bold: ink(900) > ink(400) * 1.25 };
    }, BAD.source);
    assert.deepEqual(all.fails, []); assert.equal(all.n, 32); assert.equal(all.photos, 16); assert.equal(all.mascots, 16); assert.equal(all.bold, true, "poster lettering is not bold");
    // 큰 유형 글자: 모든 폭에서 글자 획이 상자와 화면 안에 있고 동물 그림이 잘리지 않는다
    for (const w of [320, 360, 390, 412, 768, 900, 1440]) {
      await page.setViewportSize({ width: w, height: 844 });
      const bad = await page.evaluate(async () => {
        const out = [], W = document.documentElement.clientWidth, x = document.createElement("canvas").getContext("2d");
        for (const code of Object.keys(D.types)) {
          S.res = { code, sub: "B", radar: S.res.radar, order: S.res.order }; paint(); await mascot(code); await new Promise((r) => setTimeout(r, 0));
          const e = document.getElementById("r-code"), s = getComputedStyle(e), r = e.getBoundingClientRect(), fs = parseFloat(s.fontSize);
          x.font = "900 " + fs + "px " + s.fontFamily; x.letterSpacing = s.letterSpacing; const m = x.measureText(code), ink = r.left + m.actualBoundingBoxRight;
          if (ink > r.right + 0.5 || ink > W - 20) out.push(code + " ink " + ink + " box " + r.right + " of " + W);
          if (s.userSelect !== "none" && s.webkitUserSelect !== "none") out.push(code + " selectable");
          if (s.borderRightWidth !== "0px" || s.outlineStyle !== "none") out.push(code + " border");
          for (const q of document.querySelectorAll(".hero *")) { const b = q.getBoundingClientRect(); if (b.left < -1 || b.right > W + 1) out.push(code + " " + (q.id || q.className) + " outside"); }
          const g = document.getElementById("r-mas").getBoundingClientRect(), t = document.getElementById("r-title").getBoundingClientRect();
          for (const b of [r, t]) if (g.left < b.right - 1 && b.left < g.right - 1 && g.top < b.bottom - 1 && b.top < g.bottom - 1) out.push(code + " mascot overlaps text");
        }
        return out;
      });
      assert.deepEqual(bad, [], "hero " + w);
    }
    await page.setViewportSize({ width: 320, height: 640 });
    for (const s of ["home", "sum", "quiz", "result"]) { await page.evaluate((v) => { if (v === "home") home(); else if (v === "sum") { S.rounds = [1234, 999, 1001]; summary(); } else if (v === "quiz") startQuiz(); else show(v); }, s); await fit(s + " 320"); }
    Object.assign(report, all);
  } else if (mode === "viral") {
    const go = async (q) => { await page.goto(url + q, { waitUntil: "networkidle" }); };
    const play = (r) => page.evaluate((v) => { S.rounds = v; summary(); }, r), txt = (s) => page.locator(s).innerText(), tap = (s) => (mobile ? page.locator(s).tap() : page.locator(s).click());
    const clip = async () => { await page.waitForSelector("#toast.on"); return page.evaluate(() => navigator.clipboard.readText()); };
    await page.addInitScript(() => { Object.defineProperty(navigator, "share", { value: undefined }); });
    const link = "?vs_name=" + encodeURIComponent("이무리") + "&vs_ms=187&vs_type=CABK-B&vs_taunt=smoke";
    await go(link); assert.equal(await txt("#vs-in"), '🔥 이무리님이 187ms로 도발장을 던졌습니다! "1선 내가 뛸게 넌 연막이나 깔아"'); await fit("vs banner"); await shot("vsbanner");
    const p = await page.evaluate(() => [document.getElementById("vs-in").getBoundingClientRect().bottom, document.getElementById("pad").getBoundingClientRect().top, document.getElementById("pad").getBoundingClientRect().bottom, innerHeight]); assert.ok(p[0] <= p[1] && p[2] <= p[3], p.join());
    await play([170, 170, 170]); assert.equal(await txt("#vs-head"), "👑 17ms 차이로 참교육 완료!"); assert.equal(await txt("#vs-act"), "반격 도발장 되돌려보내기"); await fit("vs win"); await shot("vswin");
    assert.equal(await txt("#sum-age"), "반사신경 나이 19세");
    await page.fill("#nick", "  반격왕<script>  "); await page.locator("#nick").blur(); assert.equal(await page.inputValue("#nick"), "반격왕script"); await tap(".taunt:nth-child(3)");
    if (engine === "chrome") { await tap("#vs-act"); const s = await clip(), u = new URL(s.split("\n").pop()); assert.ok(s.startsWith("나 반사신경 19세(170ms) 나왔다!")); assert.deepEqual([...u.searchParams], [["vs_name", "반격왕script"], ["vs_ms", "170"], ["vs_taunt", "age"]]); }
    await play([200, 200, 200]); assert.equal(await txt("#vs-head"), "💀 13ms 차이로 패배!"); await fit("vs lose"); await shot("vslose"); await tap("#vs-act"); await page.waitForSelector("#s-home:not([hidden])"); assert.equal(await page.locator("#vs-in").isVisible(), true);
    await play([187, 187, 187]); assert.equal(await txt("#vs-head"), "⚡ 소름! 1ms도 안 틀리고 동점!"); await fit("vs draw");
    await go("?vs_name=%3Cimg%20src%3Dx%20onerror%3Dwindow.hacked%3D1%3E&vs_ms=200&vs_taunt=%3Cb%3E"); assert.equal(await page.locator("#vs-in img, #vs-in b").count(), 0); assert.equal(await page.evaluate(() => window.hacked), undefined); await fit("vs xss");
    await go("?vs_ms=99"); assert.equal(await page.locator("#vs-in").isVisible(), false);
    // 방 만들기
    await play([180, 180, 180]); await page.fill("#nick", "이무리"); await tap("#room-make"); await page.waitForSelector("#room-on:not([hidden])"); assert.equal(await txt("#room-id"), "Q7WD"); assert.match(await txt("#board"), /1위\s*이무리나?\s*180ms\s*👑 오늘 1선 확정/); await fit("room made");
    if (engine === "chrome") { await page.waitForTimeout(2600); await tap("#room-copy"); assert.ok((await clip()).endsWith("?room=Q7WD")); }
    await tap("#room-out"); await page.fill("#room-code", "zz"); await tap("#room-form button"); assert.equal(await txt("#room-msg"), "방 코드 4자리를 넣어 주세요");
    await page.fill("#room-code", "ZZZZ"); await tap("#room-form button"); await page.waitForFunction(() => /없는 방/.test(document.getElementById("room-msg").textContent));
    await page.fill("#room-code", "m8k4"); await tap("#room-form button"); await page.waitForFunction(() => document.querySelectorAll("#board li").length === 4);
    const rows = (await page.locator("#board li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ")); report.rows = rows; assert.match(rows[0], /^1위 1선돌격대장.*171ms 👑 오늘 1선 확정$/); assert.match(rows[1], /^2위 이무리.*180ms/); assert.match(rows[2], /<b>연막<\/b>/); assert.match(rows[3], /^꼴찌 .*💀 오늘 운전 담당$/); assert.equal(await page.locator("#board b").count(), 0); await fit("room"); await page.locator("#fx-room").scrollIntoViewIfNeeded(); if (out) await page.locator("#fx-room").screenshot({ path: path.join(out, "room_" + engine + "_" + size + ".png") });
    // 링크로 들어와서 세 번 재면 자동 입장, 결과까지 보면 유형이 붙는다
    joins.length = 0; await go("?room=m8k4"); await page.waitForFunction(() => /4명 참여 중! 지금 1위 1선돌격대장 171ms/.test(document.getElementById("room-in-t").textContent)); await fit("room banner"); await shot("roombanner");
    await play([150, 150, 150]); await page.waitForFunction(() => /^1위/.test((document.querySelector("#board li.me") || {}).innerText)); assert.equal(joins[0][1].p_nickname, "이무리"); assert.equal(await page.locator("#board li").count(), 4);
    await page.evaluate(() => { S.ans = D.questions.map(() => 0); result(); }); await page.waitForFunction(() => document.querySelector("#board li.me small")); assert.match(joins[1][1].p_mbti_code, /^[CF][AS][BI][RK]-[AB]$/); await fit("result room");
    assert.match(await page.locator("#p-yt").getAttribute("href"), /^https:\/\/www\.youtube\.com\/results\?search_query=PUBG%20/);
    await play([2100, 150, 150]); await page.waitForFunction(() => /너무 늦게/.test(document.getElementById("room-msg").textContent));
    await page.setViewportSize({ width: 320, height: 568 }); await go(link + "&room=M8K4"); await fit("both 320"); await play([200, 200, 200]); await page.waitForFunction(() => document.querySelectorAll("#board li").length === 4); await fit("sum 320");
  } else {
    const tap = async (sel) => { const l = page.locator(sel); return mobile ? l.tap() : l.click(); };
    // 첫 화면: 스크롤 없이 패드 전체가 보인다. 주소창이 화면을 가린 휴대폰 높이(664)도 본다
    const fold = () => page.evaluate(() => { const r = document.getElementById("pad").getBoundingClientRect(); return { y: scrollY, page: document.documentElement.scrollHeight, view: innerHeight, top: r.top, bottom: r.bottom, share: r.height / innerHeight, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
    if (mobile) { await page.setViewportSize({ width, height: 664 }); const s = await fold(); assert.ok(s.top >= 0 && s.bottom <= 664 && s.page <= 664, JSON.stringify(s)); await page.setViewportSize({ width, height }); }
    const f = await fold(); report.fold = f;
    assert.ok(f.y === 0 && f.top >= 0 && f.bottom <= f.view && f.page <= f.view && f.share > 0.5, JSON.stringify(f));
    assert.equal(await page.locator("#rounds").innerText().then((t) => t.replace(/\s+/g, " ").trim()), "1차 -- 2차 -- 3차 --");
    const touchPad = async () => (mobile ? page.touchscreen.tap(f.cx, f.cy) : page.mouse.click(f.cx, f.cy));
    const state = (s) => page.waitForFunction((v) => document.getElementById("pad").dataset.s === v, s, { timeout: 8000, polling: "raf" });
    const done = () => page.evaluate(() => S.rounds.length);
    const notes = await page.locator("#s-home .note").evaluateAll((els) => els.map((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [e.textContent, r.getClientRects().length, b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight]; }));
    assert.deepEqual(notes.map((n) => n.slice(1)), [[1, true], [1, true]], JSON.stringify(notes)); assert.equal(notes[1][0], "대상혁(0.13초) 기준 130ms 미만은 예측 터치로 보고 한 번 더 재검수해요");
    await fit("first"); await shot("first");
    await touchPad(); assert.equal(await page.locator("#pad").getAttribute("data-s"), "wait"); await fit("wait"); await shot("wait");
    const g = await fold(); assert.deepEqual([g.top, g.bottom, g.page], [f.top, f.bottom, f.page]);
    await touchPad(); await state("early"); assert.equal(await done(), 0); await shot("early");
    assert.match(await page.locator("#pad").innerText(), /어허 너무 빨라요!/);
    await page.waitForTimeout(4200); assert.equal(await page.locator("#pad").getAttribute("data-s"), "early");
    await touchPad(); await state("wait");
    // 신호 뒤 40ms, 125ms 는 찍은 것으로 보고 그 회차만 다시, 200ms 는 그대로 기록
    const at = (ms) => page.evaluate((w) => new Promise((ok) => {
      const p = document.getElementById("pad");
      new MutationObserver((_, o) => { if (p.dataset.s !== "go") return; o.disconnect(); const a = performance.now(); while (performance.now() - a < w); const now = performance.now; performance.now = () => t0 + w; /* 129.6 이 130 으로 반올림되지 않게 정확히 w 로 잰다 */ p.dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true, cancelable: true })); performance.now = now; setTimeout(() => ok([p.dataset.s, S.rounds.slice()]), 0); }).observe(p, { attributes: true, attributeFilter: ["data-s"] });
    }), ms);
    // 재검수 카드: 사진, 제목, 설명, 버튼이 잘리거나 겹치지 않고 패드 안에 다 들어온다
    const card = async () => {
      await page.waitForFunction(() => document.getElementById("pad-pic").naturalWidth > 0);
      assert.deepEqual(await page.locator("#pad-t, #pad-d, #pad b").allInnerTexts(), ["대상혁도 0.13초(130ms)입니다", "130ms 미만은 인간 한계 초과라 예측 터치 의심으로 한 번 더 재검수합니다! 초록불 보고 진짜 실력으로 다시 툭!", "다시 재기"]);
      const sizes = mobile ? [[width, 664], [360, 640], [320, 568], [width, height]] : [[1024, 700], [width, height]];
      for (const [w, h] of sizes) {
        await page.setViewportSize({ width: w, height: h });
        const bad = await page.evaluate(() => {
          const out = [], box = (e) => { const r = document.createRange(); r.selectNodeContents(e); return e.tagName === "IMG" || e.tagName === "B" ? e.getBoundingClientRect() : r.getBoundingClientRect(); }, p = document.getElementById("pad").getBoundingClientRect(), k = [...document.querySelectorAll("#pad img, #pad strong, #pad span, #pad b")].map(box);
          k.forEach((r, i) => { if (!r.height || r.top < p.top + 4 || r.bottom > p.bottom - 4 || r.left < p.left + 4 || r.right > p.right - 4) out.push("outside " + i + " " + JSON.stringify([r, p])); if (i && r.top < k[i - 1].bottom) out.push("overlap " + i); });
          if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth || p.bottom > innerHeight) out.push("page scroll");
          return out;
        });
        assert.deepEqual(bad, [], "guess card " + w + "x" + h);
      }
      await fit("guess");
    };
    for (const w of [40, 120, 129]) { assert.deepEqual(await at(w), ["guess", []]); await card(); if (w === 129) await shot("guess"); await page.waitForTimeout(400); if (w === 129) await tap("#pad b"); else await touchPad(); await state("wait"); assert.equal(await page.locator("#pad-pic").isVisible(), false); }
    const known = (await at(200))[1][0];
    // 두 번째 회차에서 찍어도 첫 기록은 남는다
    await state("wait"); assert.deepEqual(await at(129), ["guess", [known]]); await card(); await page.waitForTimeout(400); await touchPad(); await state("wait"); assert.ok(Math.abs(known - 200) <= 3, "known 200 got " + known);
    for (let i = 1; i < 3; i++) { await state("go"); if (i === 1) await shot("go"); await page.waitForTimeout(200); await touchPad(); await state("hit"); assert.equal(await done(), i + 1); if (i === 1) { await touchPad(); assert.equal(await done(), 2); await shot("hit"); } }
    await page.waitForSelector("#s-sum:not([hidden])");
    const r = await page.evaluate(() => ({ rounds: S.rounds, shown: +document.getElementById("sum-ms").textContent, tier: document.getElementById("sum-tier").textContent, want: tierOf(S.avg).label }));
    let avg = Math.round(r.rounds.reduce((a, b) => a + b, 0) / 3);
    assert.equal(r.shown, avg); assert.equal(r.tier, r.want); await fit("sum"); await shot("sum");
    // 나이대 순위: 고르면 바로 나오고, 바꾸면 같은 사람이 옮겨 간다
    assert.deepEqual(await page.locator(".age-btn").allInnerTexts(), ["10대", "20대", "30대", "40대 이상"]);
    const calls = []; page.on("request", (q) => { if (q.url().includes("/rpc/submit_")) calls.push(q.postDataJSON()); });
    const ranked = (age) => page.waitForFunction((a) => S.rank && S.rank.age_group === a && !document.getElementById("age-r").hidden, age, { timeout: 8000 });
    const badge = async (age) => { await ranked(age); const v = await page.evaluate(() => [document.getElementById("age-big").textContent, document.getElementById("age-sub").textContent, rankBig(S.rank), rankSub(S.rank), S.rank]); assert.equal(v[0], v[2]); assert.ok(v[1].startsWith(v[3])); await fit("rank"); return v[4]; };
    if (mode === "offline") {
      await tap(".age-btn[value='30s']"); await page.waitForSelector("#age-retry:not([hidden])"); await fit("rank error"); await shot("offline");
      await tap("#age-retry"); await page.waitForSelector("#age-retry:not([hidden])"); assert.equal(calls.length, 2); assert.equal(calls[0].p_session_id, calls[1].p_session_id);
    } else {
      await tap(".age-btn[value='20s']"); const a = await badge("20s"); await tap(".age-btn[value='30s']"); const b = await badge("30s");
      assert.equal(await page.locator(".age-btn[aria-pressed=true]").innerText(), "30대"); assert.equal(b.avg_ms, avg); await shot("rank");
      // 2초 안에 또 누른 경우: 직전 순위와 나이대를 그대로 두고 한 줄만 알린다
      crowd.limit = true; await tap(".age-btn[value='40p']"); await page.waitForSelector("#age-hint:not([hidden])");
      assert.equal(await page.locator("#age-hint").innerText(), "잠시 후 다시 눌러 주세요"); assert.equal(await page.locator("#age-hint").evaluate((e) => { const k = document.createRange(); k.selectNodeContents(e); return k.getClientRects().length; }), 1);
      assert.equal(await page.locator(".age-btn[aria-pressed=true]").innerText(), "30대"); assert.equal(await page.evaluate(() => S.rank.age_group), "30s"); await fit("limited"); await shot("limited");
      // 직전 순위가 없을 때 걸려도 막히지 않는다
      await page.evaluate(() => { S.rank = null; }); await tap(".age-btn[value='20s']"); await page.waitForSelector("#age-retry:not([hidden])"); assert.equal(await page.locator("#age-big").innerText(), "잠시 후 다시 눌러 주세요"); assert.equal(await page.locator("#to-quiz").isEnabled(), true);
      await page.waitForTimeout(150); crowd.limit = false;
      // 9명까지는 평균 막대가 없고 10명부터 나온다
      assert.equal(await page.locator("#sum-avgs").isVisible(), false); assert.equal(await page.locator("#sum-avgs").innerHTML(), "");
      crowd.total = 1291; await tap(".age-btn[value='30s']"); await badge("30s"); await page.waitForSelector("#sum-avgs:not([hidden])");
      assert.equal((await page.locator("#sum-avgs").innerText()).replace(/\s+/g, " ").trim(), "연령대별 실시간 평균 총 1,291명 참여 10대 182ms 20대 195ms 30대 212ms 40대+ --"); assert.equal(await page.locator("#sum-avgs li.on").count(), 1); assert.match(await page.locator("#sum-avgs li.on").innerText(), /^30대/);
      await fit("board"); await shot("board");
      if (mobile) assert.ok(await page.evaluate(() => scrollY === 0 && document.getElementById("redo").getBoundingClientRect().bottom <= innerHeight), "rank and both buttons fit one phone screen");
      assert.deepEqual(Object.keys(calls[0]).sort(), ["p_age_group", "p_device_type", "p_session_id", "p_t1", "p_t2", "p_t3"]);
      assert.equal(calls[0].p_session_id, await page.evaluate(() => localStorage.getItem("mri_pubg_mbti_sid_v1"))); assert.equal(calls[0].p_device_type, mobile ? "mobile" : "pc"); report.rank = [a, b];
    }

    // 반응속도만 다시: 기록만 지우고 첫 화면에서 세 번 다시 잰다
    await tap("#redo"); await page.waitForSelector("#s-home:not([hidden])");
    assert.deepEqual(await page.evaluate(() => [S.rounds.length, document.getElementById("pad").dataset.s]), [0, "idle"]);
    await touchPad(); await state("wait");
    for (let i = 0; i < 3; i++) { await state("go"); await page.waitForTimeout(190); await touchPad(); await state("hit"); assert.equal(await done(), i + 1); }
    await page.waitForSelector("#s-sum:not([hidden])");
    r.rounds = await page.evaluate(() => S.rounds.slice()); const first = avg; avg = Math.round(r.rounds.reduce((a, b) => a + b, 0) / 3);
    assert.equal(await page.locator("#sum-ms").innerText(), String(avg));
    if (mode === "offline") await page.waitForSelector("#age-retry:not([hidden])"); else assert.equal((await badge("30s")).avg_ms, avg);
    assert.equal(new Set(calls.map((c) => c.p_session_id)).size, 1); report.redo = [first, avg];

    await tap("#to-quiz");
    const N = await page.evaluate(() => D.questions.length), still = () => page.waitForFunction(() => !busy && document.getElementById("slide").className === "wrap");
    const plan = (i) => (i * 7 + 1) % 4, seenOrder = [];
    for (let i = 0; i < N; i++) {
      await page.waitForFunction((n) => S.qi === n, i); await still(); await fit("q" + i);
      const cards = await page.locator(".opt-btn").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [r.x, r.width, s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth, s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor, s.backgroundColor, s.outlineStyle].join(" "); }));
      assert.equal(cards.length, 4); assert.equal(await page.evaluate(() => document.activeElement.classList.contains("opt-btn")), false);
      if (mobile) assert.equal(new Set(cards).size, 1, "q" + i + "\n" + cards.join("\n")); else assert.equal(new Set(cards.map((c) => c.split(" rgb(255, 2")[0])).size, 1, "q" + i);
      if (i === 1) { report.q2cards = cards; await shot("question"); } assert.equal(await page.locator("#back").isDisabled(), i === 0);
      const texts = () => page.locator(".opt-btn").allInnerTexts(); seenOrder[i] = await texts();
      if (i === 3) { await tap("#back"); await page.waitForFunction(() => S.qi === 2); await still(); assert.equal(await page.locator(".opt-btn.on").count(), 1); assert.deepEqual(await texts(), seenOrder[2]); assert.equal(await page.locator(".opt-btn.on").innerText(), seenOrder[2][plan(2)]); await tap("#next"); await page.waitForFunction(() => S.qi === 3); await still(); }
      await tap(`.opt-btn:nth-child(${plan(i) + 1})`);
    }
    await page.waitForSelector("#s-result:not([hidden])"); await page.waitForSelector("#p-face img");
    const res = await page.evaluate(() => ({ r: S.res, again: judge(S.ans, S.avg), ans: S.ans, deck: S.deck }));
    assert.deepEqual(res.ans, res.deck.map((d, i) => d[plan(i)])); await page.waitForSelector("#r-mas img"); await page.waitForSelector("#d-mas img"); assert.deepEqual(res.r, res.again);
    assert.equal(await page.locator("#radar polygon#radar-me").count(), 1);
    assert.equal(await page.locator(".rx").count(), 4);
    assert.ok(await page.locator("#p-face img").evaluate((e) => e.naturalWidth > 0));
    const line = await page.evaluate(() => S.rank && rankBadge(S.rank)); assert.equal(!!line, mode !== "offline");
    assert.equal(await page.locator("#r-rank").isVisible(), !!line); if (line) assert.equal(await page.locator("#r-rank").innerText(), line);
    assert.equal(await page.locator("#r-avgs").isVisible(), mode !== "offline"); if (mode !== "offline") assert.match(await page.locator("#r-avgs").innerText(), /총 1,291명 참여/);
    await fit("result"); await shot("result");
    const [dl] = await Promise.all([page.waitForEvent("download"), tap("#save")]);
    assert.equal(dl.suggestedFilename(), `pubg-mbti-${res.r.code}-${res.r.sub}-${avg}ms.png`);
    const png = path.join(out || require("node:os").tmpdir(), `story_${engine}_${size}.png`); await dl.saveAs(png);
    const b = fs.readFileSync(png);
    assert.equal(b.subarray(1, 4).toString(), "PNG"); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1080, 1920]); assert.ok(b.length > 50000);
    await page.locator("#shot img").waitFor(); await fit("shot");
    await tap("#copy"); await page.waitForSelector("#toast.on");
    if (engine === "chrome") { const s = await page.evaluate(() => navigator.clipboard.readText()); assert.ok(s.includes(avg + "ms") && s.includes(res.r.code)); assert.equal(/30대 중 [\d,]+위/.test(s), mode !== "offline"); assert.doesNotMatch(s, BAD); }
    for (const [id, h] of [["mri", "https://mriacademy.gg/?utm_source=mbti_test&utm_medium=viral"], ["yt", "https://www.youtube.com/@MRIacademy-w6v/join"], ["gmi", "https://discord.gg/YfZD8d22wJ"]]) assert.equal(await page.locator("#cta-" + id).getAttribute("href"), h);
    // 맨 위 보기만 누르기 20번: 처음부터 다시 하기로 새로 섞이고, 결과가 한 유형에 묶이지 않는다
    const before = JSON.stringify(res.deck); await tap("#again"); await page.waitForSelector("#s-home:not([hidden])");
    const top = await page.evaluate(async () => { const out = [], decks = []; CALM = true; const ST = window.setTimeout; window.setTimeout = (f, ms) => ST(f, ms > 200 ? ms : 0); for (let n = 0; n < 20; n++) { S.avg = 200; startQuiz(); decks.push(JSON.stringify(S.deck)); while (!document.getElementById("s-quiz").hidden) { if (!busy) document.querySelector(".opt-btn").click(); await new Promise((r) => ST(r, 0)); } out.push(S.res.code); home(); } window.setTimeout = ST; return { out, decks }; });
    assert.equal(new Set([before, ...top.decks]).size, 21); assert.ok(new Set(top.out).size >= 4, top.out.join()); report.topOnly = [new Set(top.out).size, top.out.join(" ")];
    Object.assign(report, { rounds: r.rounds, avg, known200: known, result: res.r.code + "-" + res.r.sub, radar: res.r.radar, png: b.length });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ...report, errors: 0 }));
  await browser.close();
})().catch((e) => { console.error(engine, size, mode, e.message); process.exit(1); });
