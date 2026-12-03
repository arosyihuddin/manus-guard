export const log = (tag: string, level: string, msg: string) => {
  const ts = new Date().toISOString();
  console.log(`[${ts}] [${tag}] [${level}] ${msg}`);
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
