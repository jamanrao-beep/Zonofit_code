const fs = require("fs");
const path = require("path");

/**
 * Family names are the ones @expo/vector-icons asks Font.isLoaded for:
 * material, ionicons, feather. PoppinsMedium is the splash face.
 * The file name has to match that family or Android still tries to download it.
 */
const FONT_SOURCES = [
  ["material", "material.ttf"],
  ["ionicons", "ionicons.ttf"],
  ["feather", "feather.ttf"],
  ["PoppinsMedium", "PoppinsMedium.ttf"],
];

function fontFile(projectRoot, fileName) {
  return path.join(projectRoot, "assets", "fonts", fileName);
}

function payloadPath(projectRoot) {
  return path.join(projectRoot, "lib", "iconFontPayload.js");
}

function payloadStubPath(projectRoot) {
  return path.join(projectRoot, "lib", "iconFontPayload.stub.js");
}

function isIconSetRequest(origin, moduleName) {
  if (!origin || !moduleName) return false;
  const fromVectorIcons =
    origin.includes(`${path.sep}@expo${path.sep}vector-icons${path.sep}`) ||
    origin.includes("/@expo/vector-icons/") ||
    origin.includes("\\@expo\\vector-icons\\");
  if (!fromVectorIcons) return false;
  const normalized = String(moduleName).replace(/\\/g, "/");
  return normalized === "./createIconSet" || normalized.endsWith("/createIconSet");
}

function isFontPayloadRequest(origin, moduleName) {
  if (!origin || !moduleName) return false;
  const fromLoader =
    origin.includes(`${path.sep}ensureIconFonts.`) ||
    origin.includes("/ensureIconFonts.") ||
    origin.includes("\\ensureIconFonts.");
  if (!fromLoader) return false;
  const normalized = String(moduleName).replace(/\\/g, "/");
  return normalized === "./iconFontPayload" || normalized.endsWith("/iconFontPayload");
}

function ensureDevFontPayload(projectRoot) {
  const sources = FONT_SOURCES.map(([name, fileName]) => [name, fontFile(projectRoot, fileName)]);
  const newest = sources.reduce((max, [, file]) => {
    const stat = fs.statSync(file);
    return Math.max(max, stat.mtimeMs);
  }, 0);
  const output = payloadPath(projectRoot);
  const current = fs.existsSync(output) ? fs.statSync(output).mtimeMs : 0;
  if (current >= newest && newest > 0) return output;

  const entries = sources.map(([name, file]) => {
    const encoded = fs.readFileSync(file).toString("base64");
    return `${JSON.stringify(name)}:${JSON.stringify(encoded)}`;
  });
  fs.writeFileSync(output, `exports.payload={${entries.join(",")}};\n`);
  return output;
}

module.exports = {
  FONT_SOURCES,
  fontFile,
  payloadPath,
  payloadStubPath,
  isIconSetRequest,
  isFontPayloadRequest,
  ensureDevFontPayload,
};
