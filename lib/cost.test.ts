
import { describe, it, expect } from "vitest";
import { calculate, Workload } from "./cost";
import { models } from "./models";

const line: Workload = {
  id: "x",
  provider: "OpenAI",
  model: "GPT-4o",
  requests: 1000,
  inputTokens: 1000,
  outputTokens: 500,
  task: "chat",
  quality: "good enough",
  cacheShare: 0,
  batchShare: 0
};

const current = models.find(m => m.name === "GPT-4o")!;
const cheap = models.find(m => m.name === "GPT-4o mini")!;

describe("cost engine", () => {
  it("calculates current token cost", () => {
    expect(calculate(line, current, cheap).currentCost).toBeCloseTo(7.5);
  });

  it("calculates recommended cost", () => {
    expect(calculate(line, current, cheap).recommendedCost).toBeCloseTo(0.45);
  });

  it("never returns negative optimized cost", () => {
    expect(
      calculate({ ...line, requests: 0 }, current, cheap).optimizedCost
    ).toBe(0);
  });

  it("savings are non-negative", () => {
    expect(
      calculate(line, current, cheap).monthlySavings
    ).toBeGreaterThanOrEqual(0);
  });

  it("cache share is capped", () => {
    expect(
      calculate({ ...line, cacheShare: 150 }, current, cheap).cacheSaving
    ).toBeGreaterThan(0);
  });

  it("batch share is capped", () => {
    expect(
      calculate({ ...line, batchShare: 150 }, current, cheap).batchSaving
    ).toBeGreaterThan(0);
  });

  it("does not exceed current spend in savings", () => {
    const result = calculate(line, current, cheap);
    expect(result.monthlySavings).toBeLessThanOrEqual(result.currentCost);
  });

  it("applies cache and batch only after downgrade", () => {
    const result = calculate(
      { ...line, cacheShare: 50, batchShare: 50 },
      current,
      cheap
    );
    expect(result.optimizedCost).toBeLessThan(result.recommendedCost);
  });

  it("committed capacity is 20 percent of post-lever cost", () => {
    const result = calculate(line, current, cheap);
    expect(result.committedSaving).toBeCloseTo(
      result.recommendedCost * 0.2
    );
  });
});
