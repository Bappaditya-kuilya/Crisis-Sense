import assert from "node:assert/strict";
import test from "node:test";
import { composeSosMessage } from "../src/utils/sosMessage.ts";

test("composeSosMessage includes location and plain message", () => {
  assert.equal(
    composeSosMessage({
      message: "Water entering home",
      location: "Haldia Sector B",
      peopleCount: "",
      hasInjury: false,
    }),
    "SOS near Haldia Sector B: Water entering home",
  );
});

test("composeSosMessage appends people count and injury phrases when set", () => {
  assert.equal(
    composeSosMessage({
      message: "Trapped on ground floor",
      location: "Durgachak",
      peopleCount: "5",
      hasInjury: true,
    }),
    "SOS near Durgachak: Trapped on ground floor 5 people affected. Injured person needs urgent medical ambulance.",
  );
});

test("composeSosMessage ignores zero or non-numeric people counts", () => {
  for (const peopleCount of ["0", "-2", "abc", "  "]) {
    const composed = composeSosMessage({
      message: "Need boat",
      location: "Tamluk",
      peopleCount,
      hasInjury: false,
    });
    assert.equal(composed, "SOS near Tamluk: Need boat");
  }
});
