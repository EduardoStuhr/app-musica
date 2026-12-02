import {cp, mkdir, readFile, writeFile} from "node:fs/promises";
await mkdir("dist", {recursive:true});
await cp("web", "dist", {recursive:true});
await cp("catalog.json", "dist/catalog.json");
await cp("pages/search.mjs", "dist/search.mjs");
const html = await readFile("web/index.html", "utf8");
await writeFile("dist/index.html", html.replace('<html lang="pt-BR">', '<html lang="pt-BR" data-host="pages">'));
