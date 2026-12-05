const real = require("../node_modules/@expo/vector-icons/build/createIconSet.js");
const { guardIconSet } = require("./guardIconSet");

const factory = typeof real === "function" ? real : real.default;

function guardedCreateIconSet() {
  return guardIconSet(factory.apply(null, arguments));
}

module.exports = guardedCreateIconSet;
module.exports.default = guardedCreateIconSet;

if (real && typeof real === "object") {
  for (const key of Object.keys(real)) {
    if (key !== "default" && key !== "__esModule") {
      module.exports[key] = real[key];
    }
  }
}
