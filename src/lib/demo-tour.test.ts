import { describe, expect, test } from "vitest";
import {
  demoTourSpeeds,
  demoTourSteps,
  nextDemoTourStep,
} from "./demo-tour";

describe("demo tour script", () => {
  test("keeps every autoplay step local and tied to a visible focus target", () => {
    expect(demoTourSteps).toHaveLength(7);
    expect(demoTourSteps.every((step) => step.href.startsWith("/") && step.focusId.length > 0)).toBe(true);
  });

  test("advances in order and stops after the final prepared screen", () => {
    expect(nextDemoTourStep(0)).toBe(1);
    expect(nextDemoTourStep(demoTourSteps.length - 2)).toBe(demoTourSteps.length - 1);
    expect(nextDemoTourStep(demoTourSteps.length - 1)).toBeNull();
  });

  test("offers deliberate playback speeds", () => {
    expect(demoTourSpeeds).toEqual([1, 1.5, 2]);
  });
});
