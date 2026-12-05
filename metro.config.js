const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withNativewind } = require("nativewind/metro");
const {
  isIconSetRequest,
  isFontPayloadRequest,
  ensureDevFontPayload,
  payloadStubPath,
} = require("./lib/iconFontSetup");

const projectRoot = __dirname;

/** @type {import('expo/metro-config').MetroConfig} */
const config = withNativewind(getDefaultConfig(projectRoot));
const upstream = config.resolver.resolveRequest;
const guardPath = path.join(projectRoot, "lib", "guardedCreateIconSet.js");

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const origin = context.originModulePath;
  if (isIconSetRequest(origin, moduleName)) {
    return { type: "sourceFile", filePath: guardPath };
  }
  if (isFontPayloadRequest(origin, moduleName)) {
    const production = process.env.NODE_ENV === "production" || process.env.BABEL_ENV === "production";
    return {
      type: "sourceFile",
      filePath: production ? payloadStubPath(projectRoot) : ensureDevFontPayload(projectRoot),
    };
  }
  if (typeof upstream === "function") {
    return upstream(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
