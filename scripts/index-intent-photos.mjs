import { readdirSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { photoKey } from "../shared/photo-key.mjs";

const keys = {};
for (const folder of readdirSync("public/samples").sort()) {
  for (const view of ["front","back"]) {
    const path = "/samples/" + folder + "/" + view + ".jpg";
    if (existsSync("public"+path)) keys[path]=photoKey(readFileSync("public"+path).toString("base64"));
  }
}
const source = "export default "+JSON.stringify(keys,null,2)+";\n";
const file="shared/intent-photos.mjs";
if (process.argv.includes("--check")) {
  if (readFileSync(file,"utf8")!==source) throw Error("Rebuild sample identity index with node scripts/index-intent-photos.mjs");
} else writeFileSync(file,source);
