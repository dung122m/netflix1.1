import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeRouteUrl } from "@/components/layout/NavigationProgressBar";

describe("NavigationProgressBar.normalizeRouteUrl", () => {
  it("normalizes %20 and + space encoding to the exact same canonical URL", () => {
    const windowLocationUrl = normalizeRouteUrl("/browse", "?keyword=kim%20sae%20ron");
    const searchParamsUrl = normalizeRouteUrl("/browse", "keyword=kim+sae+ron");
    assert.equal(windowLocationUrl, "/browse?keyword=kim+sae+ron");
    assert.equal(windowLocationUrl, searchParamsUrl);
  });

  it("normalizes Vietnamese search queries and query param order", () => {
    const encoded = normalizeRouteUrl(
      "/browse",
      "?page=2&keyword=tr%E1%BA%A5n%20th%C3%A0nh",
    );
    const reordered = normalizeRouteUrl(
      "/browse",
      "keyword=trấn+thành&page=2",
    );
    assert.equal(encoded, reordered);
  });

  it("normalizes percent-encoded pathnames consistently", () => {
    assert.equal(
      normalizeRouteUrl("/dien-vien/tr%E1%BA%A5n-th%C3%A0nh", ""),
      normalizeRouteUrl("/dien-vien/trấn-thành", ""),
    );
  });

  it("handles empty search and missing leading question mark", () => {
    assert.equal(normalizeRouteUrl("/browse", ""), "/browse");
    assert.equal(normalizeRouteUrl("/browse", "?"), "/browse");
  });
});
