import type { scoreRelease } from "../src/core/scorer.ts";

type Amounts = { taxCents: number; totalCents: number };
export const taxReplay: {
  expected: Amounts;
  broken: Amounts & { status: number };
  fixed: Amounts & { status: number };
  release: Record<"before" | "approved" | "fixed", Pick<ReturnType<typeof scoreRelease>, "decision" | "hardGates">>;
};
