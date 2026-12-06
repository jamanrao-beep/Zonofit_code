const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  clampAdSpendPaise,
  adSpendInrToPaise,
  computeEconomyMetrics,
} = require("../dist/lib/economyMetrics.js");

test("credits in circulation computes ₹10 fitness value and ₹8 conversion liability", () => {
  const res = computeEconomyMetrics({
    creditsCirculated: 180 - 12,
    creditPurchasePrice: 10,
    creditConversionValue: 8,
    marketingAdSpendPaise: 680000,
    acquiredCustomers: 20,
  });

  assert.equal(res.creditsCirculated, 168);
  assert.equal(res.creditsFitnessValueInr, 1680);
  assert.equal(res.creditsCashValueInr, 1344);
  assert.equal(res.marketingAdSpendInr, 6800);
  assert.equal(res.acquiredCustomers, 20);
  assert.equal(res.cacInr, 340);
});

test("CAC returns null cleanly when ad spend is unset or there are zero customers", () => {
  const unsetSpend = computeEconomyMetrics({
    creditsCirculated: 524,
    marketingAdSpendPaise: 0,
    acquiredCustomers: 12,
  });
  assert.equal(unsetSpend.cacInr, null);

  const zeroCustomers = computeEconomyMetrics({
    creditsCirculated: 0,
    marketingAdSpendPaise: 500000,
    acquiredCustomers: 0,
  });
  assert.equal(zeroCustomers.cacInr, null);
});

test("negative or invalid ad spend inputs clamp safely", () => {
  assert.equal(clampAdSpendPaise(-500), 0);
  assert.equal(clampAdSpendPaise("bad", 2000), 2000);
  assert.equal(adSpendInrToPaise(340), 34000);
  assert.equal(adSpendInrToPaise(-10), null);
});

test("admin dashboard does not show hardcoded 340/4250 CAC or Est. LTV estimates", () => {
  const dashSrc = fs.readFileSync(
    path.join(__dirname, "../../admin-portal/src/app/dashboard/page.tsx"),
    "utf8"
  );
  assert.doesNotMatch(dashSrc, /Est\. LTV/);
  assert.doesNotMatch(dashSrc, /4,250/);
  assert.doesNotMatch(dashSrc, /LTV : CAC/);
});
