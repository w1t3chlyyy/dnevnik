import { execFile } from "node:child_process";
import path from "node:path";

export function localVoice(wav) {
  const cwd = path.join(process.cwd(), "asr-runtime");
  return new Promise((resolve, reject) => {
    const proc = execFile(path.join(cwd, "recognize"), [], {
      cwd, timeout: 24000, maxBuffer: 256 * 1024, env: {OPENBLAS_NUM_THREADS:"1"},
    }, (err, stdout) => {
      if (err) return reject(err);
      try {
        resolve(stdout.split("\0").map(s => JSON.parse(s).text).filter(Boolean).join(" ").trim());
      } catch (error) { reject(error); }
    });
    proc.stdin.on("error",reject);
    proc.stdin.end(wav.subarray(44));
  });
}
