import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractGenresFromText,
  extractCountriesFromText,
  extractTypeFromText,
  buildUserTasteProfile,
} from "@/services/movies/forYouService";

describe("forYouService - Taste Profile & Slug Extraction", () => {
  it("1. Extracts genres from both Vietnamese display names and hyphenated slugs", () => {
    assert.deepEqual(
      extractGenresFromText("Hành Động, Tình Cảm").map((g) => g.slug),
      ["hanh-dong", "tinh-cam"]
    );
    assert.deepEqual(
      extractGenresFromText("phieu-luu,tam-ly,vien-tuong").map((g) => g.slug),
      ["tam-ly", "vien-tuong", "phieu-luu"]
    );
  });

  it("2. Does not falsely tag 'drama', 'romance', or 'manga' as 'kinh-di' via 'ma' substring", () => {
    const dramaGenres = extractGenresFromText("drama romance manga").map((g) => g.slug);
    assert.equal(dramaGenres.includes("kinh-di"), false);
    assert.ok(dramaGenres.includes("tam-ly"));
    assert.ok(dramaGenres.includes("tinh-cam"));
    assert.ok(dramaGenres.includes("hoat-hinh"));

    const horrorGenres = extractGenresFromText("phim ma kinh di").map((g) => g.slug);
    assert.ok(horrorGenres.includes("kinh-di"));
  });

  it("3. Extracts countries and types from hyphenated slugs", () => {
    assert.deepEqual(
      extractCountriesFromText("han-quoc, au-my").map((c) => c.slug),
      ["han-quoc", "au-my"]
    );
    assert.equal(extractTypeFromText("phim-bo")?.slug, "phim-bo");
    assert.equal(extractTypeFromText("phim-le")?.slug, "phim-le");
  });

  it("4. buildUserTasteProfile handles slug favoriteGenres, preferredCountries, and preferredFormat without falling back to guest", () => {
    const profile = buildUserTasteProfile(
      [],
      ["phieu-luu", "tam-ly"],
      [],
      ["han-quoc"],
      "live_action_preferred"
    );

    assert.equal(profile.isGuest, false);
    assert.deepEqual(
      profile.genres.map((g) => g.slug).sort(),
      ["phieu-luu", "tam-ly"]
    );
    assert.deepEqual(
      profile.countries.map((c) => c.slug),
      ["han-quoc"]
    );
    assert.equal(profile.formatPreference, "live_action_preferred");
  });
});
