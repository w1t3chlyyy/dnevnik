import { readFileSync, writeFileSync } from "node:fs";
const brands = {
  gmail: "EA4335",
  maildotru: "005FF9",
  googledocs: "4285F4",
  googlesheets: "16A160",
  googledrive: "149B68",
  googlecalendar: "246BFC",
  notion: "111111",
  zoom: "2D8CFF",
  instagram: "D62976",
  telegram: "229ED9",
  vk: "0077FF",
  figma: "161616",
  miro: "FFCA00",
  trello: "0079BF",
  github: "171717",
  googleslides: "ECB100",
  googleforms: "7647D5",
  googletasks: "1967DD",
  youtube: "F00000",
  googlemeet: "008A68",
  googlekeep: "F8AA00",
  dropbox: "0061FF",
  gitlab: "EA643B",
  todoist: "E44332",
};
for (const [k, v] of Object.entries(brands)) {
  const svg = readFileSync(
    "node_modules/simple-icons/icons/" + k + ".svg",
    "utf8",
  );
  writeFileSync(
    "public/brands/" + k + ".svg",
    svg.replace("<svg ", '<svg fill="#' + v + '" '),
  );
}
