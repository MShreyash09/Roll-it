export async function waitForCheck(read, {attempts=24,delay=5000,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}) {
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 24) {
    throw new RangeError("attempts must be an integer from 1 to 24");
  }
  for (let i = 0; i < attempts; i++) {
    const status = await read();
    if (status === "success" || status === "failure") return status;
    if (status !== "pending") throw new TypeError("Invalid check status");
    if (i + 1 < attempts) await sleep(delay);
  }
  return "pending";
}