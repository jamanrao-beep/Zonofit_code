const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { guardIconSet } = require("./guardIconSet");
const { isIconSetRequest, isFontPayloadRequest, ensureDevFontPayload, fontFile } = require("./iconFontSetup");

test("a failed icon font download does not reject", async () => {
  delete global.__zonofitIconFonts;
  class Icon {
    componentDidMount() {
      return Promise.reject(new Error("Unable to download asset from url"));
    }
    static loadFont() {
      return Promise.reject(new Error("Unable to download asset from url"));
    }
    static getImageSource() {
      return Promise.reject(new Error("Unable to download asset from url"));
    }
  }
  const Guarded = guardIconSet(Icon);
  const instance = new Guarded();
  await instance.componentDidMount();
  await Guarded.loadFont();
  assert.equal(await Guarded.getImageSource("home", 24, "#000"), null);
});

test("icon mount waits until the font preload finishes", async () => {
  let started = false;
  let release = () => {};
  global.__zonofitIconFonts = new Promise((resolve) => {
    release = resolve;
  });
  class Icon {
    componentDidMount() {
      started = true;
      return Promise.resolve("loaded");
    }
  }
  const Guarded = guardIconSet(Icon);
  const instance = new Guarded();
  let settled = false;
  const pending = instance.componentDidMount().then((value) => {
    settled = true;
    return value;
  });
  await Promise.resolve();
  assert.equal(started, false);
  release();
  assert.equal(await pending, "loaded");
  assert.equal(settled, true);
  delete global.__zonofitIconFonts;
});

test("only vector-icons createIconSet is redirected", () => {
  const origin = path.join("node_modules", "@expo", "vector-icons", "build", "MaterialIcons.js");
  assert.equal(isIconSetRequest(origin, "./createIconSet"), true);
  assert.equal(isIconSetRequest(origin, "../createIconSet.js"), false);
  assert.equal(
    isIconSetRequest(path.join("lib", "guardedCreateIconSet.js"), "../node_modules/@expo/vector-icons/build/createIconSet.js"),
    false
  );
  assert.equal(isFontPayloadRequest(path.join("lib", "ensureIconFonts.ts"), "./iconFontPayload"), true);
  assert.equal(isFontPayloadRequest(path.join("app", "index.tsx"), "./iconFontPayload"), false);
});

test("dev font payload round-trips the real font bytes", () => {
  const projectRoot = path.join(__dirname, "..");
  const output = ensureDevFontPayload(projectRoot);
  const payload = require(output).payload;
  for (const [name, fileName] of [
    ["material", "material.ttf"],
    ["ionicons", "ionicons.ttf"],
    ["feather", "feather.ttf"],
    ["PoppinsMedium", "PoppinsMedium.ttf"],
  ]) {
    const raw = fs.readFileSync(fontFile(projectRoot, fileName));
    const decoded = Buffer.from(payload[name], "base64");
    assert.equal(decoded.length, raw.length, name);
    assert.equal(decoded.equals(raw), true, name);
  }
});
