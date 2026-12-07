// Retry com backoff exponencial para falhas de sincronização.

export function createRetryManager({
  canRetry,
  onRetry,
  baseDelay = 2000,
  maxDelay = 60_000,
}) {
  let timer = null;
  let delay = baseDelay;

  function schedule() {
    if (!canRetry()) return;
    if (timer) clearTimeout(timer);

    timer = setTimeout(() => {
      timer = null;
      onRetry();
    }, delay);

    delay = Math.min(delay * 2, maxDelay);
  }

  function clear() {
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function reset() {
    delay = baseDelay;
  }

  return { schedule, clear, reset };
}
