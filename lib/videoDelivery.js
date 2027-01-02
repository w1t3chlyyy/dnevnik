import { Api } from "grammy";
import { deliver, check } from "./promotion.mjs";
import { channel } from "./publishChannel";
export async function videoFile(fileId, range) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const file = await new Api(token).getFile(fileId);
  check(
    file.file_path && file.file_size <= 20 * 1024 * 1024,
    "Для загрузки нужен MP4 до 20 МБ.",
  );
  const response = await fetch(
    "https://api.telegram.org/file/bot" + token + "/" + file.file_path,
    {
      headers: range ? { Range: range } : {},
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!response.ok) throw Error("download");
  return response;
}
export async function sendJob(job) {
  const result = await deliver(
    job.owner_id,
    job.payload,
    job.profile_id,
    job.container,
    channel,
    job.id,
  );
  if (!result.upload) return result;
  const youtube = job.platform === "youtube";
  const file = await (await videoFile(job.payload.fileId)).blob();
  const form = new FormData();
  if (!youtube) form.append("video_file", file, "video.mp4");
  const response = await fetch(result.upload, {
    method: youtube ? "PUT" : "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: youtube ? { "Content-Type": "video/mp4" } : {},
    body: youtube ? file : form,
  });
  const data = await response.json();
  if (!response.ok || data.error || !(youtube ? data.id : data.video_id))
    throw Error("upload");
  return {
    message: youtube
      ? "Загружено · https://youtu.be/" +
        data.id +
        (data.status?.privacyStatus === "public"
          ? ""
          : " · проверь видимость в Studio")
      : "Загружено в VK Видео · " + data.video_id,
  };
}
