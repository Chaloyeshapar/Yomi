export type DownloadProgress = {
  /** Cumulative bytes already written to the partial file. */
  bytes: number;
  /** Smoothed transfer speed, in bytes per second. */
  bytesPerSecond: number;
  /** Estimated seconds until the file is complete, or null until speed is known. */
  secondsRemaining: number | null;
  /** Last byte count used to calculate speed. */
  sampledBytes: number;
  /** Time of the last speed sample. */
  sampledAt: number;
};

/**
 * Keeps a smoothed speed estimate without writing progress to persistent storage.
 * Samples are cumulative so resumed downloads use the same byte coordinate system.
 */
export function sampleDownloadProgress(
  previous: DownloadProgress | null,
  bytes: number,
  totalBytes: number,
  now = Date.now(),
): DownloadProgress {
  const total = Number.isFinite(totalBytes) ? Math.max(0, totalBytes) : 0;
  const received = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  const safeBytes = total > 0 ? Math.min(received, total) : received;

  if (!previous || safeBytes < previous.bytes || now < previous.sampledAt) {
    return {
      bytes: safeBytes,
      bytesPerSecond: 0,
      secondsRemaining: null,
      sampledBytes: safeBytes,
      sampledAt: now,
    };
  }

  const elapsed = (now - previous.sampledAt) / 1000;
  const delta = Math.max(0, safeBytes - previous.sampledBytes);
  let bytesPerSecond = previous.bytesPerSecond;
  let sampledBytes = previous.sampledBytes;
  let sampledAt = previous.sampledAt;

  // Waiting for a meaningful interval avoids noisy estimates from tiny native callbacks.
  if (elapsed >= 0.5 && delta > 0) {
    const instantaneous = delta / elapsed;
    bytesPerSecond = bytesPerSecond > 0
      ? bytesPerSecond * 0.65 + instantaneous * 0.35
      : instantaneous;
    sampledBytes = safeBytes;
    sampledAt = now;
  }

  const remaining = Math.max(0, total - safeBytes);
  return {
    bytes: safeBytes,
    bytesPerSecond,
    secondsRemaining: bytesPerSecond > 0 && total > 0 ? Math.ceil(remaining / bytesPerSecond) : null,
    sampledBytes,
    sampledAt,
  };
}
