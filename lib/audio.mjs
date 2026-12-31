import { OggOpusDecoder } from "ogg-opus-decoder";

// Telegram voice notes use Opus in Ogg. Normalize in memory before sending to ASR.
export async function toWav(bytes) {
  const decoder = new OggOpusDecoder({ sampleRate: 16000 });
  await decoder.ready;
  try {
    const {
      channelData,
      samplesDecoded: n,
      sampleRate: hz,
    } = await decoder.decodeFile(bytes);
    if (!n || n > hz * 301) throw Error("Invalid Opus duration");
    const out = Buffer.alloc(44 + 2 * n);
    out.write("RIFF");
    out.writeUInt32LE(36 + 2 * n, 4);
    out.write("WAVEfmt ", 8);
    out.writeUInt32LE(16, 16);
    out.writeUInt16LE(1, 20);
    out.writeUInt16LE(1, 22);
    out.writeUInt32LE(hz, 24);
    out.writeUInt32LE(hz * 2, 28);
    out.writeUInt16LE(2, 32);
    out.writeUInt16LE(16, 34);
    out.write("data", 36);
    out.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      const v =
        channelData.length === 2
          ? (channelData[0][i] + channelData[1][i]) / 2
          : channelData[0][i];
      out.writeInt16LE(
        Math.round(32767 * Math.max(-1, Math.min(1, v))),
        44 + i * 2,
      );
    }
    return out;
  } finally {
    decoder.free();
  }
}
