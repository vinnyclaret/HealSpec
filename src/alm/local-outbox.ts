import { readFile, readdir } from "node:fs/promises";
import { atomicWrite, guardedPath } from "../core/path-guard.ts";
import { failureSignature } from "./dedup.ts";
import type { AlmAdapter, Defect, Evidence, Story } from "./adapter.ts";

export function localOutbox(root: string): AlmAdapter {
  return {
    async getStory(id) {
      const path = await guardedPath(root, "src/alm/stories.json");
      const story = JSON.parse(await readFile(path, "utf8")) as Story;
      if (story.id !== id) throw new Error("Unknown synthetic story");
      return story;
    },
    async recordFailure(storyId, ids, evidence) {
      const rules = [...new Set(ids)].sort();
      const signature = failureSignature(storyId, rules);
      const id = `DEF-${signature}`;
      if (!/^[a-f0-9-]{36}$/.test(evidence.runId) || evidence.reportPath !== `artifacts/reports/${evidence.runId}.json`) {
        throw new Error("Invalid ALM evidence attachment");
      }
      await readFile(await guardedPath(root, evidence.reportPath));
      const folder = `artifacts/alm/${id}`;
      const evidenceName = `${folder}/evidence/${evidence.runId}.json`;
      await atomicWrite(await guardedPath(root, evidenceName), JSON.stringify(evidence, null, 2) + "\n");
      const entries = await readdir(await guardedPath(root, `${folder}/evidence`));
      const attachments = await Promise.all(entries.filter(name => /^[a-f0-9-]{36}\.json$/.test(name)).sort()
        .map(async name => JSON.parse(await readFile(await guardedPath(root, `${folder}/evidence/${name}`), "utf8")) as Evidence));
      // Evidence is journaled by run ID. Concurrent runs never rewrite each other's attachments.
      const defect: Defect = { id, storyId, rules, evidence: attachments };
      await atomicWrite(await guardedPath(root, `${folder}/defect.json`),
        JSON.stringify({ id, storyId, rules, evidenceDirectory: "evidence/" }, null, 2) + "\n");
      return defect;
    },
  };
}
