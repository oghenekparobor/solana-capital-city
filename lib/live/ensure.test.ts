import { describe, expect, it } from "vitest";
import { decide } from "./ensure";

describe("ensure relay", () => {
  it("leaves a healthy relay alone", () => expect(decide({ heartbeatAge: 10, quietFor: 2, step: 0 })).toBe("running"));
  it("starts one that is down or has never run", () => {
    expect(decide({ heartbeatAge: 200, quietFor: 200, step: 3 })).toBe("start");
    expect(decide({ heartbeatAge: null, quietFor: null, step: 0 })).toBe("start");
  });
  it("restarts one that is up but receiving nothing", () => expect(decide({ heartbeatAge: 10, quietFor: 1000, step: 1 })).toBe("restart"));
  it("does not restart one that paused to save credits", () => expect(decide({ heartbeatAge: 10, quietFor: 9000, step: 3 })).toBe("paused"));
});
