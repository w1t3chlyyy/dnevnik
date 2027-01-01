import { InputFile } from "grammy";
export async function sendExport(ctx, link, format) {
  try {
    const url = new URL(link);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)(figma\.com|figma-alpha-api\.s3[.-][\w.-]+\.amazonaws\.com|s3[.-][\w.-]+\.amazonaws\.com|s3\.amazonaws\.com)$/.test(
        url.hostname,
      )
    )
      throw Error();
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(18000),
      cache: "no-store",
    });
    if (!r.ok) throw Error();
    let size = 0;
    const chunks = [];
    for await (const chunk of r.body) {
      size += chunk.length;
      if (size > 49 * 1024 * 1024) throw Error();
      chunks.push(chunk);
    }
    if (!size) throw Error();
    return await ctx.replyWithDocument(
      new InputFile(Buffer.concat(chunks), "Frame." + format),
      { protect_content: false },
    );
  } catch {
    throw Error("download");
  }
}
