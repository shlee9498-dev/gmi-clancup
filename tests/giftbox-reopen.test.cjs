"use strict";
// 받았어요를 누른 기프티콘 다시 보기 — 두 화면(killrace/gifts.html · killnaegi-app.html) 모두 인증된 「열기」 길만 쓴다
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const APP = read("killnaegi-app.html");
const BOX = read("killrace", "gifts.html");
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clock = { t: 1_000_000 };
const FakeDate = { now: () => clock.t, parse: Date.parse };

function appCard() {
  const ctx = vm.createContext({ esc, roundOf: (n) => n, Date: FakeDate });
  vm.runInContext(cut(APP, "var GIFT = {", "var connectCard") + cut(APP, "function giftCard(", '$("giftOut").addEventListener') + ";this.OPENED = OPENED; this.card = giftCard;", ctx);
  return ctx;
}
function boxCard(verified = true) {
  const ctx = vm.createContext({ esc, when: () => "", G: { verified }, opened: {}, shipFor: null, Date: FakeDate });
  vm.runInContext(cut(BOX, "function stateOf(", "function shipForm(") + ";this.card = giftHtml;", ctx);
  return ctx;
}
const gift = (o) => ({ id: 16, kind: "gifticon", item: "치킨", state: "received", receivedAt: "2026-12-25T00:00:00Z", purged: false, ...o });

test("앱: 받은 상품에 다시 보기 버튼이 있고, 연 뒤에는 쿠폰이 보인다", () => {
  const c = appCard();
  assert.match(c.card(gift(), true), /data-gift="open" data-id="16">다시 보기</);
  c.OPENED[16] = { code: null, imageUrl: "https://x.test/a.png", seenAt: clock.t };
  assert.match(c.card(gift(), true), /<img src="https:\/\/x\.test\/a\.png"/);
});
test("앱: 지워짐 · 만료 · 본인 확인 전에는 다시 보기가 없다", () => {
  const c = appCard();
  c.OPENED[16] = { code: "TEST", seenAt: clock.t };
  for (const [g, v] of [[gift({ purged: true }), true], [gift({ state: "expired", receivedAt: null }), true], [gift(), false]]) {
    const h = c.card(g, v);
    assert.doesNotMatch(h, /data-gift="open"/); assert.doesNotMatch(h, /TEST/);
  }
});
test("앱: 1분짜리 사진 주소는 묵히지 않고 다시 받게 한다", () => {
  const c = appCard();
  c.OPENED[16] = { imageUrl: "https://x.test/a.png", seenAt: clock.t - 50001 };
  const h = c.card(gift({ state: "opened", receivedAt: null }), true);
  assert.doesNotMatch(h, /<img/); assert.match(h, />다시 보기</); assert.match(h, /30일 동안 여기서 다시 볼 수 있어요/);
});
test("기프티콘함: 지난 상품에 다시 보기, 연 뒤에는 쿠폰", () => {
  const c = boxCard();
  assert.match(c.card(gift()), /data-open="16">다시 보기</);
  c.opened[16] = { code: "TEST", imageUrl: null, seenAt: clock.t };
  const h = c.card(gift());
  assert.match(h, /TEST/); assert.doesNotMatch(h, /data-got/);
});
test("기프티콘함: 지워짐 · 만료 · 취소 · 본인 확인 전에는 열기가 없다", () => {
  for (const [g, v] of [[gift({ purged: true }), true], [gift({ state: "expired", receivedAt: null }), true], [gift({ state: "cancelled" }), true], [gift(), false]])
    assert.doesNotMatch(boxCard(v).card(g), /data-open/);
});
test("기프티콘함: 받았어요 옆에 다시 볼 수 있다는 안내 · 새 상품에는 아직 없음", () => {
  assert.match(boxCard().card(gift({ state: "opened", receivedAt: null })), /data-got="16"[\s\S]*「지난 상품」에서 다시 볼 수 있어요/);
  assert.doesNotMatch(boxCard().card(gift({ state: "registered", receivedAt: null })), /data-got|지난 상품/);
});
test("실물 상품은 다시 보기 대상이 아니다", () => {
  const g = gift({ kind: "physical", ship: { state: "received" } });
  assert.doesNotMatch(appCard().card(g, true), /data-gift="open"/);
  assert.doesNotMatch(boxCard().card(g), /data-open/);
});
