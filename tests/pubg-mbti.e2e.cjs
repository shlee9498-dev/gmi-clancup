"use strict";
// 브라우저 전체 흐름 검사. 단위 테스트와 달리 Playwright가 필요해서 .test 이름을 쓰지 않는다
// PW=<playwright 경로> node tests/pubg-mbti.e2e.cjs <주소> <chrome|webkit> <가로x세로> <스크린샷 폴더>
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const pw = require(process.env.PW || "playwright");
const [url, engine, size, out] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
const mobile = width < 600;
const BAD = /[\u00b7\u2022\u30fb\u318d]|회비 0원|무료|조건 없/;

(async () => {
  const browser = engine === "webkit" ? await pw.webkit.launch() : await pw.chromium.launch({ channel: "chrome" });
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1, acceptDownloads: true });
  if (engine === "chrome") await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage(), errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push("console " + m.text()));
  page.on("pageerror", (e) => errors.push("page " + e.message));
  page.on("response", (r) => r.status() >= 400 && errors.push(r.status() + " " + r.url()));
  const shot = (n) => out && page.screenshot({ path: path.join(out, `${n}_${engine}_${size}.png`), fullPage: n === "result" });
  const fit = async (n) => {
    const r = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.body.innerText]);
    assert.ok(r[0] <= r[1], `${n} overflow ${r[0]} > ${r[1]}`); assert.doesNotMatch(r[2], BAD, n);
  };
  const tap = async (sel) => { const l = page.locator(sel); return mobile ? l.tap() : l.click(); };
  const touchPad = async () => { const b = await page.locator("#pad").boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; return mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y); };
  const state = (s) => page.waitForFunction((v) => document.getElementById("pad").dataset.s === v, s, { timeout: 8000, polling: "raf" });
  const done = () => page.evaluate(() => S.rounds.length);

  assert.equal((await page.goto(url, { waitUntil: "networkidle" })).status(), 200);
  await fit("home"); await shot("home");
  await tap("#start"); await state("wait");
  const box = await page.locator("#pad").boundingBox();
  assert.ok(box.height >= 280 && box.y + box.height <= height, "pad box " + JSON.stringify(box));
  await fit("wait"); await shot("wait");

  await touchPad(); await state("early"); assert.equal(await done(), 0);
  assert.match(await page.locator("#pad").innerText(), /성급한 프리파이어/); await shot("early");
  await page.waitForTimeout(4300); assert.equal(await done(), 0); assert.equal(await page.locator("#pad").getAttribute("data-s"), "early");
  await touchPad(); await state("wait");
  const waits = [];
  for (let i = 0; i < 3; i++) {
    const w0 = Date.now(); await state("go"); waits.push(Date.now() - w0);
    if (i === 1) await shot("go");
    await page.waitForTimeout(140); await touchPad(); await state("hit");
    assert.equal(await done(), i + 1);
    if (i === 1) { await touchPad(); assert.equal(await done(), 2); }
    if (i < 2) { await state("wait"); if (i === 0) { await touchPad(); await state("early"); assert.equal(await done(), 1); await page.waitForTimeout(400); await touchPad(); await state("wait"); } }
  }
  await page.waitForSelector("#s-sum:not([hidden])");
  const r = await page.evaluate(() => ({ rounds: S.rounds, shown: +document.getElementById("sum-ms").textContent, tier: document.getElementById("sum-tier").textContent }));
  const avg = Math.round(r.rounds.reduce((a, b) => a + b, 0) / 3);
  assert.equal(r.shown, avg);
  const names = ["인간 에임핵 (프로 최상위급)", "프로게이머 컷 통과 (상위 3%)", "빡겜 상위권 피지컬 (상위 15%)", "대한민국 배그 평균 (전형적 실전파)", "여유만만 뇌지컬 후보 (운영 필수형)"];
  assert.equal(r.tier, names[[150, 185, 225, 270, Infinity].findIndex((m) => avg <= m)]);
  await fit("sum"); await shot("sum");

  // 알고 있는 시각에 누르면 그 값이 그대로 나오는지: 신호 뒤 200ms
  await tap("#redo");
  const known = await page.evaluate(() => new Promise((ok) => {
    const p = document.getElementById("pad");
    new MutationObserver((_, o) => { if (p.dataset.s !== "go") return; o.disconnect(); const a = performance.now(); while (performance.now() - a < 200); p.dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true, cancelable: true })); setTimeout(() => ok(S.rounds[0]), 0); }).observe(p, { attributes: true, attributeFilter: ["data-s"] });
  }));
  assert.ok(Math.abs(known - 200) <= 3, "known 200 got " + known);
  await page.evaluate((v) => { stop(); S.rounds = v; summary(); }, r.rounds);

  await tap("#to-quiz");
  for (let i = 0; i < 8; i++) {
    await page.waitForFunction((n) => document.getElementById("q-no").textContent === n + " / 8", i + 1);
    await page.waitForTimeout(200); await fit("q" + i);
    if (i === 3) { await tap("#back"); await page.waitForFunction(() => document.getElementById("q-no").textContent === "3 / 8"); await page.waitForTimeout(200); await page.locator(".opt").first().click(); await page.waitForFunction(() => document.getElementById("q-no").textContent === "4 / 8"); await page.waitForTimeout(200); }
    if (i === 4) await shot("quiz");
    await tap(`.opt:nth-child(${i % 2 + 1})`);
  }
  await page.waitForSelector("#s-result:not([hidden])");
  const code = await page.locator("#r-code").innerText();
  assert.match(code, /^[CF][AS][BI][RK]$/);
  for (const id of ["name", "sum", "rx", "ms", "tier", "splits", "tip", "axes", "good", "weak", "pos", "gun", "duo-code", "duo-name"]) assert.ok((await page.locator("#r-" + id).innerText()).trim(), id);
  assert.ok((await page.locator("#r-code").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))) >= 76, "code size");
  await fit("result"); await shot("result-top"); await shot("result");

  const [dl] = await Promise.all([page.waitForEvent("download"), tap("#save")]);
  assert.equal(dl.suggestedFilename(), `pubg-mbti-${code}-${avg}ms.png`);
  const png = path.join(out || require("node:os").tmpdir(), `card_${engine}_${size}.png`); await dl.saveAs(png);
  const b = fs.readFileSync(png);
  assert.equal(b.subarray(1, 4).toString(), "PNG"); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [1080, 1920]); assert.ok(b.length > 20480);
  await page.locator("#shot img").waitFor(); await fit("shot");

  await tap("#copy"); await page.waitForSelector("#toast.on");
  let copied = "읽기 권한 없음";
  if (engine === "chrome") { copied = await page.evaluate(() => navigator.clipboard.readText()); assert.ok(copied.includes(avg + "ms") && copied.includes(code) && copied.includes("https://kill.mriacademy.gg/pubg-mbti.html")); assert.doesNotMatch(copied, BAD); }
  assert.equal(await page.locator("#cta-mri").getAttribute("href"), "https://mriacademy.gg/?utm_source=mbti_test&utm_medium=viral");
  assert.equal(await page.locator("#cta-gmi").getAttribute("href"), "https://discord.gg/YfZD8d22wJ");

  // 16유형 전부: 결과 화면 넘침, 카드 글자가 테두리와 아래 문구를 넘지 않는지
  const all = await page.evaluate(async () => {
    const bad = [], seen = [];
    for (const code of Object.keys(TYPES)) for (const ms of [98, 168, 252, 1234]) {
      S.avg = ms; S.rounds = [ms, ms, ms]; S.ans = [...code].flatMap((v) => [v, v]); result(); await cardFonts();
      const c = drawCard(code, ms);
      if (S.code !== code) bad.push(code + " code"); if (c.bottom > 1660) bad.push(code + " bottom " + c.bottom); if (c.widest > 1002) bad.push(code + " wide " + c.widest);
      if (document.documentElement.scrollWidth > innerWidth) bad.push(code + " page"); if (ms === 98) seen.push(Math.round(c.bottom));
    }
    return { bad, seen, font: document.fonts.check('800 40px "Pretendard Variable"', "반응") };
  });
  assert.deepEqual(all.bad, []);
  await page.setViewportSize({ width: 320, height: 640 }); await fit("result 320");
  for (const s of ["home", "react", "sum", "quiz"]) { await page.evaluate((v) => show(v), s); await fit(s + " 320"); }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ engine, size, rounds: r.rounds, avg, tier: r.tier, known200: known, waits, code, png: b.length, cardBottom: all.seen, font: all.font, copied, errors: 0 }));
  await browser.close();
})().catch((e) => { console.error(engine, size, e.message); process.exit(1); });
