export const tools = {
  github: ["GITHUB_LIST_COMMITS"],
  gitlab: ["GITLAB_LIST_REPOSITORY_COMMITS"],
  figma: ["FIGMA_GET_FILE_JSON", "FIGMA_RENDER_IMAGES_OF_FILE_NODES"],
};
export const validPath = (p) =>
  typeof p === "string" &&
  p.length < 300 &&
  p.split("/").length >= 2 &&
  p.split("/").every((x) => /^[\w.-]+$/.test(x) && x !== "." && x !== "..");
export function operation(
  k,
  { path, branch, count = 1, file, node, format = "png" },
) {
  if (k === "figma") {
    if (!/^[a-zA-Z0-9_-]{5,128}$/.test(file || "")) throw Error("file");
    if (!node)
      return [
        tools.figma[0],
        { file_key: file, response_detail: "full" },
        "https://api.figma.com/v1/files/" + file,
      ];
    if (
      !/^\d+:\d+$/.test(node) ||
      !["png", "jpg", "svg", "pdf"].includes(format)
    )
      throw Error("node");
    return [
      tools.figma[1],
      { file_key: file, ids: node, format },
      "https://api.figma.com/v1/images/" +
        file +
        "?" +
        new URLSearchParams({ ids: node, format }),
    ];
  }
  if (
    !validPath(path) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 10 ||
    (branch && !/^[\w./-]{1,120}$/.test(branch))
  )
    throw Error("project");
  const [owner, repo, ...rest] = path.split("/");
  const params = { per_page: count };
  if (k === "github" && !rest.length) {
    if (branch) params.sha = branch;
    return [
      tools.github[0],
      { owner, repo, ...params },
      "https://api.github.com/repos/" +
        path +
        "/commits?" +
        new URLSearchParams(params),
    ];
  }
  if (k !== "gitlab") throw Error("project");
  if (branch) params.ref_name = branch;
  return [
    tools.gitlab[0],
    { project_id: encodeURIComponent(path), ...params },
    "https://gitlab.com/api/v4/projects/" +
      encodeURIComponent(path) +
      "/repository/commits?" +
      new URLSearchParams(params),
  ];
}
export function unwrap(data) {
  for (let i = 0; i < 7 && data != null; i++) {
    if (typeof data === "string") {
      data = JSON.parse(data);
      continue;
    }
    if (Array.isArray(data) || data.document || data.images) return data;
    data =
      data.commits ??
      data.items ??
      data.data ??
      data.response_data ??
      data.response ??
      data.result;
  }
  throw Error("format");
}
