import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const shared = new URL("public/feedback/", root);
const privateFiles = new URL("private-tracker/", root);
const output = new URL("dist-tracker/", root);
const assets = ["ui.js", "court-picker.js", "court-name.js", "engine.js", "roster.js", "formation-defaults.js", "report.js", "courtline.css", "tvvc-crest.png"];
const privateAssets = ["session.js", "private.js", "private.css", "rotation-editor.html", "rotation-editor.js", "rotation-viewer.js", "rotation-lineup.mjs", "film-room.html"];
const allowed = new Set(["index.html", ...assets, ...privateAssets]);
await mkdir(output, { recursive: true });
for (const name of await readdir(output)) {
  if (!allowed.has(name)) throw Error(`Unexpected private tracker output file: ${name}`);
}
for (const [source, files] of [[shared, assets], [privateFiles, privateAssets]]) {
  for (const name of files) await copyFile(new URL(name, source), new URL(name, output));
}
const template = await readFile(new URL("index.html", shared), "utf8");
const privateHead = `<meta name="tracker-deployment" content="private" />
    <link rel="stylesheet" href="private.css" />
    <script defer src="session.js"></script>
    <script defer src="private.js"></script>`;
const html = template.replace("<head>", "<head>\n    " + privateHead)
  .replace(/(src|href)="([\w-]+\.(?:js|png|css))"/g, '$1="/$2"');
await writeFile(new URL("index.html", output), html);
console.log("Built private tracker in dist-tracker/");
