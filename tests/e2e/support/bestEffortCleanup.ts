export type CleanupAttempt = {
  label: string;
  run: () => Promise<void>;
};

export async function runCleanupAttempts(
  attempts: readonly CleanupAttempt[],
  verify: () => Promise<void>,
): Promise<void> {
  const failures: Error[] = [];

  for (const attempt of attempts) {
    try {
      await attempt.run();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      failures.push(new Error(`${attempt.label}: ${detail}`));
    }
  }

  try {
    await verify();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    failures.push(new Error(`leftover verification: ${detail}`));
  }

  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `Disposable cleanup encountered ${failures.length} failure(s)`,
    );
  }
}
