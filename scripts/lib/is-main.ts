import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** True when the module was run directly, also through a symlinked path. */
export function isMain(moduleUrl: string, argv1: string | undefined = process.argv[1]): boolean {
  return argv1 !== undefined && realpathSync(argv1) === realpathSync(fileURLToPath(moduleUrl));
}
