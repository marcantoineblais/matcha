/** Runs once when the Next.js server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startChecker } = await import("@/src/libs/trackers/checker");
  startChecker();
}
