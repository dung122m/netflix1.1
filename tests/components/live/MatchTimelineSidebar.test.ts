import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCompactKeyEventDisplay,
  formatCommentaryText,
} from "@/components/live/MatchTimelineSidebar";

describe("MatchTimelineSidebar Compact Key Event Formatting", () => {
  it("1. Rút gọn bàn thắng ESPN kèm tỷ số thời điểm ghi bàn và kiến tạo về 2 dòng gọn", () => {
    const res = buildCompactKeyEventDisplay({
      type: "goal",
      event: {
        playerName: "Ryan Gauld",
        homeAway: "home",
      },
      rawText:
        "Goal! Vancouver Whitecaps FC 3, San Jose Earthquakes 2. Ryan Gauld (Vancouver Whitecaps FC) left footed shot from the centre of the box to the centre of the goal. Assisted by Emmanuel Sabbi.",
      homeTeamName: "Vancouver Whitecaps",
      awayTeamName: "San Jose Earthquakes",
    });

    assert.equal(res.title, "Ryan Gauld");
    assert.equal(res.scoreTag, "3 - 2");
    assert.equal(res.teamLabel, "Vancouver Whitecaps");
    assert.equal(res.subtitle, "Kiến tạo: Emmanuel Sabbi");
    assert.equal(res.isHome, true);
  });

  it("2. Rút gọn thẻ vàng/thẻ đỏ dài thành tên cầu thủ + đội + lý do ngắn tiếng Việt", () => {
    const res = buildCompactKeyEventDisplay({
      type: "yellow-card",
      event: {
        playerName: "Ronaldo Vieira",
        homeAway: "away",
      },
      rawText: "Ronaldo Vieira (San Jose Earthquakes) is shown the yellow card for a bad foul.",
      homeTeamName: "Vancouver Whitecaps",
      awayTeamName: "San Jose Earthquakes",
    });

    assert.equal(res.title, "Ronaldo Vieira");
    assert.equal(res.teamLabel, "San Jose Earthquakes");
    assert.equal(res.subtitle, "Lỗi nguy hiểm");
    assert.equal(res.isHome, false);
  });

  it("3. Nhận diện bàn thắng phạt đền và bàn phản lưới gọn gàng", () => {
    const penGoal = buildCompactKeyEventDisplay({
      type: "goal",
      event: { playerName: "Harry Kane", homeAway: "home", isPenalty: true },
      rawText: "Goal! Bayern Munich 2, Dortmund 0. Harry Kane (Bayern Munich) converts the penalty with a right footed shot.",
      homeTeamName: "Bayern Munich",
      awayTeamName: "Dortmund",
    });
    assert.equal(penGoal.scoreTag, "2 - 0");
    assert.equal(penGoal.subtitle, "Phạt đền");

    const ownGoal = buildCompactKeyEventDisplay({
      type: "goal",
      event: { playerName: "John Doe", homeAway: "away", isOwnGoal: true },
      rawText: "Own Goal by John Doe, Team B. Team A 1, Team B 0.",
      homeTeamName: "Team A",
      awayTeamName: "Team B",
    });
    assert.equal(ownGoal.subtitle, "Phản lưới");
  });

  it("4. Rút gọn thay người và hỏng phạt đền từ text bình luận gốc", () => {
    const sub = buildCompactKeyEventDisplay({
      type: "substitution",
      rawText: "Substitution, Tottenham Hotspur. Conor Gallagher replaces Pedro Porro.",
      homeTeamName: "Arsenal",
      awayTeamName: "Tottenham Hotspur",
    });
    assert.equal(sub.title, "Vào: Conor Gallagher");
    assert.equal(sub.subtitle, "Ra: Pedro Porro");
    assert.equal(sub.teamLabel, "Tottenham Hotspur");
    assert.equal(sub.isHome, false);

    const missedPen = buildCompactKeyEventDisplay({
      type: "missed-penalty",
      rawText:
        "Penalty saved. Thomas Müller (Vancouver Whitecaps FC) right footed shot saved in the bottom left corner by Earl Edwards Jr. (San Jose Earthquakes).",
      homeTeamName: "Vancouver Whitecaps",
      awayTeamName: "San Jose Earthquakes",
    });
    assert.equal(missedPen.title, "Thomas Müller");
    assert.equal(missedPen.teamLabel, "Vancouver Whitecaps");
    assert.equal(missedPen.subtitle, "Hỏng phạt đền · Thủ môn cản phá");
  });

  it("5. Việt hóa đồng bộ các dòng diễn biến thường (phạt góc, phạm lỗi, đá phạt, dứt điểm, bù giờ)", () => {
    assert.equal(
      formatCommentaryText("Corner, San Jose Earthquakes. Conceded by Tate Johnson."),
      "Phạt góc cho San Jose Earthquakes (Tate Johnson phá bóng).",
    );
    assert.equal(
      formatCommentaryText("Bruno Caicedo (Vancouver Whitecaps FC) wins a free kick on the left wing."),
      "Bruno Caicedo (Vancouver Whitecaps FC) mang về quả đá phạt ở cánh trái.",
    );
    assert.equal(
      formatCommentaryText("Foul by Eduard Löwen (San Jose Earthquakes)."),
      "Eduard Löwen (San Jose Earthquakes) phạm lỗi.",
    );
    assert.equal(
      formatCommentaryText(
        "Attempt saved. Rodrigo Muniz (Fulham) right footed shot from the right side of the box is saved in the bottom right corner by Jordan Pickford (Everton). Assisted by David Affengruber with a through ball.",
      ),
      "Rodrigo Muniz (Fulham) dứt điểm bị Jordan Pickford cản phá từ đường chuyền của David Affengruber.",
    );
    assert.equal(
      formatCommentaryText(
        "Attempt missed. Milton Delgado (Boca Juniors) right footed shot from outside the box is too high. Assisted by Santiago Ascacíbar.",
      ),
      "Milton Delgado (Boca Juniors) dứt điểm chệch khung thành từ đường chuyền của Santiago Ascacíbar.",
    );
    assert.equal(
      formatCommentaryText("Fourth official has announced 3 minutes of added time."),
      "Hiệp đấu có 3 phút bù giờ.",
    );
    assert.equal(
      formatCommentaryText("Second Half ends, Everton 2, Fulham 2."),
      "Hết hiệp 2 (2 - 2).",
    );
    assert.equal(
      formatCommentaryText("Corner, St. Louis City SC. Conceded by Ran Binyamin."),
      "Phạt góc cho St. Louis City SC (Ran Binyamin phá bóng).",
    );
    assert.equal(
      formatCommentaryText("Ryan Gauld (Vancouver Whitecaps FC) hits the bar with a right footed shot from the centre of the box."),
      "Ryan Gauld (Vancouver Whitecaps FC) dứt điểm trúng xà ngang.",
    );
  });
});
