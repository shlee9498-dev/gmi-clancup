const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const INDEX = read("index.html");

function go(search, hash) {
  let to = null;
  const js = INDEX.match(/<script>([\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(js, { location: { search, hash, replace: (u) => { to = u; } } });
  return to;
}

test("root opens the killrace app and keeps query, tab and login token", () => {
  assert.equal(go("", ""), "killnaegi-app.html#home");
  assert.equal(go("?v=1", "#gift"), "killnaegi-app.html?v=1#gift");
  assert.equal(go("", "#token=a.b.c&nonce=n"), "killnaegi-app.html#token=a.b.c&nonce=n");
  assert.equal(go("", "#archive"), "gdcup.html#archive");
});

test("root and app link previews describe the app, not G드컵", () => {
  for (const f of ["index.html", "killnaegi-app.html"]) {
    const head = read(f).split("</head>")[0].split("<style>")[0];
    assert.match(head, /og:title" content="GmI 킬내기 앱 \| 선물함"/, f);
    assert.match(head, /og:description" content="[^"]*기프티콘/, f);
    for (const m of head.match(/<(?:title|meta)[^\n]*/g)) assert.doesNotMatch(m, /G드컵|시즌4|9\/12/, f);
  }
});

test("G드컵 pages go back to the archive page", () => {
  for (const f of ["briefing.html", "gdcup-add.html", "roster.html", "gmi-final-bible.html", "gdcup-history.html", "gdcup-s2.html", "gdcup-s3.html"]) {
    assert.match(read(f), /href="gdcup\.html"/, f);
    assert.doesNotMatch(read(f), /href="(\.\/)?index\.html"/, f);
  }
});
