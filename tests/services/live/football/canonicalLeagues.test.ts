import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveCanonicalTournament } from "../../../../src/services/live/football/canonicalLeagues";
import { detectTournament } from "../../../../src/services/live/football/tournamentDetector";

describe("Confederation Champions League disambiguation", () => {
  it("detectTournament classifies AFC, CAF, CONCACAF before UEFA", () => {
    assert.equal(
      detectTournament("AFC Champions League Elite: Al Nassr vs Al Wasl", "Al Nassr", "Al Wasl", "football"),
      "AFC Champions League Elite"
    );
    assert.equal(
      detectTournament("AFC Champions League Two: Team A vs Team B", "Team A", "Team B", "football"),
      "AFC Champions League Two"
    );
    assert.equal(
      detectTournament("Cúp C1 châu Á: Al Nassr vs Al Wasl", "Al Nassr", "Al Wasl", "football"),
      "AFC Champions League"
    );
    assert.equal(
      detectTournament("CAF Champions League: Al Ahly vs Esperance", "Al Ahly", "Esperance", "football"),
      "CAF Champions League"
    );
    assert.equal(
      detectTournament("CONCACAF Champions Cup: Inter Miami vs Monterrey", "Inter Miami", "Monterrey", "football"),
      "CONCACAF Champions Cup"
    );
    assert.equal(
      detectTournament("UEFA Champions League: Arsenal vs Real Madrid", "Arsenal", "Real Madrid", "football"),
      "UEFA Champions League"
    );
  });

  it("resolveCanonicalTournament never overwrites AFC/CAF/CONCACAF with UEFA Champions League", () => {
    assert.equal(
      resolveCanonicalTournament({
        tournament: "AFC Champions League Elite",
        title: "Al Nassr vs Al Wasl",
        team1: "Al Nassr",
        team2: "Al Wasl",
        sport: "football",
      }),
      "AFC Champions League Elite"
    );
    assert.equal(
      resolveCanonicalTournament({
        tournament: "Cúp C1 châu Á",
        title: "Al Nassr vs Al Wasl",
        team1: "Al Nassr",
        team2: "Al Wasl",
        sport: "football",
      }),
      "AFC Champions League"
    );
    assert.equal(
      resolveCanonicalTournament({
        tournament: "CAF Champions League",
        title: "Al Ahly vs Esperance",
        team1: "Al Ahly",
        team2: "Esperance",
        sport: "football",
      }),
      "CAF Champions League"
    );
    assert.equal(
      resolveCanonicalTournament({
        tournament: "CONCACAF Champions Cup",
        title: "Inter Miami vs Monterrey",
        team1: "Inter Miami",
        team2: "Monterrey",
        sport: "football",
      }),
      "CONCACAF Champions Cup"
    );
    assert.equal(
      resolveCanonicalTournament({
        tournament: "UEFA Champions League",
        title: "Arsenal vs Real Madrid",
        team1: "Arsenal",
        team2: "Real Madrid",
        sport: "football",
      }),
      "UEFA Champions League"
    );
    assert.equal(
      resolveCanonicalTournament({
        tournament: "Giải Đấu Khác",
        title: "Al Nassr vs Al Wasl",
        team1: "Al Nassr",
        team2: "Al Wasl",
        sport: "football",
        score: { leagueSlug: "afc.champions", leagueName: "AFC Champions League" } as never,
      }),
      "AFC Champions League"
    );
  });
});
