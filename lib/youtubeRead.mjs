export async function youtubeRead(yt, mode, filter) {
  const opts = { timeout: 6500 };
  const list = async (resource, params) => {
    const { data } = await yt[resource].list(params, opts);
    return data;
  };
  const own = { mine: true, maxResults: 50, part: ["snippet"] };
  if (mode === "subscriptions") {
    const data = await list("subscriptions", own);
    return {
      total: data.pageInfo?.totalResults,
      items: (data.items || []).map((r) => [
        r.snippet.title,
        null,
        { date: r.snippet.publishedAt },
      ]),
    };
  }
  let playlistId;
  if (mode === "videos") {
    const data = await list("playlists", own);
    const match = data.items?.filter(
      (r) => r.snippet.title.toLowerCase() === filter.toLowerCase(),
    );
    if (match?.length !== 1) throw Error("playlist");
    playlistId = match[0].id;
  } else {
    const data = await list("channels", {
      mine: true,
      part: ["snippet", "statistics", "contentDetails"],
    });
    if (mode === "stats")
      return {
        items: (data.items || []).map((r) => [
          r.snippet.title,
          null,
          {
            views: Number(r.statistics.viewCount),
            videos: Number(r.statistics.videoCount),
            subscribers: r.statistics.hiddenSubscriberCount
              ? undefined
              : Number(r.statistics.subscriberCount),
            created: r.snippet.publishedAt,
          },
        ]),
      };
    playlistId = data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  }
  if (!playlistId) throw Error("playlist");
  const data = await list("playlistItems", {
    playlistId,
    maxResults: 30,
    part: ["contentDetails"],
  });
  const id = (data.items || [])
    .map((x) => x.contentDetails.videoId)
    .filter(Boolean);
  if (!id.length) return { items: [], total: data.pageInfo?.totalResults };
  const videos = await list("videos", { id, part: ["snippet", "statistics"] });
  return {
    total: data.pageInfo?.totalResults,
    items: (videos.items || []).map((r) => [
      r.snippet.title,
      null,
      {
        date: r.snippet.publishedAt,
        views: Number(r.statistics?.viewCount),
        likes: Number(r.statistics?.likeCount),
        comments: Number(r.statistics?.commentCount),
      },
    ]),
  };
}
