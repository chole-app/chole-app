import { execFileSync } from "node:child_process";

const CONTAINER = "supabase_db_chole-rank";

export function dbAvailable(): boolean {
  try {
    execFileSync("docker", ["exec", CONTAINER, "pg_isready", "-U", "postgres"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Runs SQL inside one transaction that is ALWAYS rolled back, so tests never change local data. */
export function sqlRollback(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-t", "-A"],
    { input: `BEGIN;\n${sql}\nROLLBACK;\n`, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
  );
}
