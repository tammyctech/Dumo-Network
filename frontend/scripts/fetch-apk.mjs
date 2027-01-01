// Copies the latest Android app into the site, so it downloads from our own address.
// A failed download never blocks the website build.
import { writeFile } from "node:fs/promises";

const RELEASE = "https://api.github.com/repos/tammyctech/Dumo-Network/releases/latest";
const DOWNLOAD = "https://github.com/tammyctech/Dumo-Network/releases/latest/download/polleye.apk";
const target = name => new URL(`../public/${name}`, import.meta.url);

try {
  const apk = await fetch(DOWNLOAD);
  if (!apk.ok) throw new Error(`APK download returned ${apk.status}`);
  const bytes = Buffer.from(await apk.arrayBuffer());
  await writeFile(target("polleye.apk"), bytes);
  console.log(`Added polleye.apk (${Math.round(bytes.length / 1e6)} MB)`);

  const release = await fetch(RELEASE);
  if (release.ok) await writeFile(target("app-version.json"), JSON.stringify({ name: (await release.json()).name }));
} catch (error) {
  console.warn(`APK not added: ${error.message}`);
}
