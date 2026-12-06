import assert from "node:assert/strict";
import test from "node:test";
import { topCountry } from "./marketDetect";
import { marketFor } from "./market";

test("topCountry picks the country with the most impressions, as a 2-letter code", () => {
  assert.equal(topCountry([{ keys: ["can"], impressions: 40 }, { keys: ["usa"], impressions: 900 }]), "us");
  assert.equal(topCountry([{ keys: ["usa"], impressions: 5 }]), null); // too little to call
  assert.equal(topCountry([{ keys: ["zzz"], impressions: 500 }]), null);
});

test("marketFor: override, then Search Console country, then ccTLD", () => {
  assert.equal(marketFor({ url: "foo.com", detectedMarket: "us" }), "us");
  assert.equal(marketFor({ url: "foo.com", market: "ca", detectedMarket: "us" }), "ca");
  assert.equal(marketFor({ url: "foo.com" }), null);
});
