import { describe, expect, it } from "vitest";
import { amharicName } from "./productName";

describe("amharicName", () => {
  it("drops the Latin part in brackets", () => {
    expect(amharicName({ name: "ፈሳሽ ሳሙና (Largo)" })).toBe("ፈሳሽ ሳሙና");
    expect(amharicName({ name: "በረኪና (Barikina)" })).toBe("በረኪና");
  });

  it("uses the Amharic local name when the name is Latin", () => {
    expect(amharicName({ name: "Largo Liquid Soap", localName: "ላርጎ" })).toBe("ላርጎ");
  });

  it("keeps a Latin name when there is no Amharic one", () => {
    expect(amharicName({ name: "Bleach (Strong)" })).toBe("Bleach (Strong)");
    expect(amharicName({})).toBe("");
  });
});
