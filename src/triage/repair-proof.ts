export type RepairRun = {
  exitCode: number | null;
  signal: string | null;
  locatorMismatch: boolean;
};

export function repairVerified(registered: RepairRun, proposed: RepairRun, applied?: RepairRun) {
  return registered.exitCode === 1 && !registered.signal && registered.locatorMismatch &&
    proposed.exitCode === 0 && !proposed.signal &&
    (!applied || (applied.exitCode === 0 && !applied.signal));
}
