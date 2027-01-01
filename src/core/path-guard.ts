import { lstat, mkdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";

import { hasTraversal } from "./application-schema.ts";
export { hasTraversal };

export const missing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

export class PathViolation extends Error {}

export async function guardedPath(root: string, name: string): Promise<string> {
  if (hasTraversal(name)) throw new PathViolation("PATH_TRAVERSAL_ATTEMPT: unsafe relative path");
  const base = await realpath(root);
  let target = base;
  for (const part of name.split(/[\\/]/u)) {
    target = join(target, part);
    const info = await lstat(target).catch(error => {
      if (!missing(error)) throw error;
      return undefined;
    });
    if (info) {
      const resolved = await realpath(target);
      if (info.isSymbolicLink() || relative(base, resolved) !== relative(base, target) ||
          (info.isFile() && info.nlink !== 1)) {
        throw new PathViolation("PATH_TRAVERSAL_ATTEMPT: linked workspace path");
      }
    }
  }
  return target;
}

export async function atomicWrite(destination: string, data: string, mode?: number) {
  const parent = dirname(destination);
  await mkdir(parent, { recursive: true });
  const temporary = join(parent, `.healspec-${randomUUID()}.tmp`);
  await writeFile(temporary, data, { flag: "wx", mode });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(temporary, destination);
        break;
      } catch (error) {
        // Concurrent readers or replacements on Windows can temporarily deny rename.
        if (process.platform !== "win32" || attempt >= 4 || !(error instanceof Error) ||
            !("code" in error) || !["EPERM", "EBUSY", "EACCES"].includes(String(error.code))) throw error;
        await setTimeout(10 * 2 ** attempt);
      }
    }
  } finally {
    await unlink(temporary).catch(error => { if (!missing(error)) throw error; });
  }
}
