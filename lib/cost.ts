import { Model } from "./models";
export type Workload = { id:string; provider:string; model:string; requests:number; inputTokens:number; outputTokens:number; task:string; quality:string; cacheShare:number; batchShare:number };
export function calculate(line: Workload, current: Model, alternative: Model) {
 const inputM = line.requests * line.inputTokens / 1_000_000;
 const outputM = line.requests * line.outputTokens / 1_000_000;
 const currentCost = inputM * current.input + outputM * current.output;
 const recommendedCost = inputM * alternative.input + outputM * alternative.output;
 const downgradeSaving = Math.max(0, currentCost - recommendedCost);
 // Avoid stacking caching/batch on the replaced model: apply them only to recommended cost.
 const cacheSaving = recommendedCost * Math.min(100,Math.max(0,line.cacheShare)) / 100 * 0.5;
 const batchSaving = (recommendedCost-cacheSaving) * Math.min(100,Math.max(0,line.batchShare)) / 100 * 0.5;
 const afterLevers = Math.max(0,recommendedCost-cacheSaving-batchSaving);
 const committedSaving = afterLevers * 0.2;
 const optimizedCost = Math.max(0,afterLevers-committedSaving);
 return {currentCost, recommendedCost, downgradeSaving, cacheSaving, batchSaving, committedSaving, optimizedCost, monthlySavings:Math.max(0,currentCost-optimizedCost)};
}
