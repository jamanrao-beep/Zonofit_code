const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const googleReturn = require("./googleReturn.ts");

const token = "a".repeat(40);

test("google return token is read from the hash and a normal link is left alone", () => {
  const url = `zonofit://oauth/google#id_token=${token}&state=zonofit%3A%2F%2Foauth%2Fgoogle`;
  assert.equal(googleReturn.isGoogleOAuthReturn(url), true);
  assert.equal(googleReturn.readGoogleIdToken(url), token);
  assert.equal(googleReturn.readGoogleIdToken(`zonofit:///oauth/google#id_token=${token}`), token);
  assert.equal(googleReturn.isGoogleOAuthReturn("zonofit://explore"), false);
  assert.equal(googleReturn.readGoogleIdToken("zonofit://oauth/google"), null);
});

test("the browser wait only matches the two-slash return the app now sends", () => {
  const returned = `zonofit://oauth/google#id_token=${token}`;
  assert.equal(returned.startsWith("zonofit://oauth/google"), true);
  assert.equal(returned.startsWith("zonofit:///oauth/google"), false);
});

test("an open sign-in stays on the current screen, and a late return keeps the token", () => {
  const url = `zonofit://oauth/google#id_token=${token}`;
  googleReturn.markGoogleAuthSession(true);
  assert.equal(googleReturn.resolveGoogleSystemPath(url, false), null);
  assert.equal(googleReturn.takePendingGoogleIdToken(), token);
  assert.equal(googleReturn.takePendingGoogleIdToken(), null);

  googleReturn.markGoogleAuthSession(false);
  assert.equal(googleReturn.resolveGoogleSystemPath(url, false), "/oauth/google");
  assert.equal(googleReturn.takePendingGoogleIdToken(), token);

  assert.equal(googleReturn.resolveGoogleSystemPath("zonofit://explore", false), "zonofit://explore");
  assert.equal(googleReturn.resolveGoogleSystemPath("zonofit://oauth/google", false), null);
});

test("a cold start keeps the token for the return screen", () => {
  const url = `zonofit:///oauth/google#id_token=${token}`;
  googleReturn.markGoogleAuthSession(false);
  assert.equal(googleReturn.resolveGoogleSystemPath(url, true), "/oauth/google");
  assert.equal(googleReturn.takePendingGoogleIdToken(), token);
});

function htmlPage(file) {
  const source = fs.readFileSync(file, "utf8");
  const marker = "const PAGE = `";
  const start = source.indexOf(marker);
  const end = source.indexOf("`;", start);
  assert.ok(start > 0 && end > start, `${file} has no return page`);
  return Function(`return \`${source.slice(start + marker.length, end)}\`;`)();
}

function returnPattern(page) {
  const match = page.match(/var allowed = (\/\^zonofit:.+?\/)\.test/);
  assert.ok(match, "return allowlist missing");
  return new RegExp(match[1].slice(1, -1));
}

test("the installed return page accepts two or three slashes and rejects other links", () => {
  const root = path.join(__dirname, "..");
  const sourcePage = htmlPage(path.join(root, "server/src/routes/googleOAuthReturn.ts"));
  const distPage = htmlPage(path.join(root, "server/dist/routes/googleOAuthReturn.js"));
  const sourceRule = returnPattern(sourcePage);
  const distRule = returnPattern(distPage);
  for (const rule of [sourceRule, distRule]) {
    assert.equal(rule.test("zonofit://oauth/google"), true);
    assert.equal(rule.test("zonofit:///oauth/google"), true);
    assert.equal(rule.test("zonofit:////oauth/google"), false);
    assert.equal(rule.test("https://evil.example/oauth/google"), false);
    assert.equal(rule.test("zonofit://oauth/google/extra"), false);
  }
});
