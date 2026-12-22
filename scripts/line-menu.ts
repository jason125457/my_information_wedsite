/** Puts the picture menu (assets/line/menu.png) in the LINE chat. Run it again after changing the picture or its links. */
import { readFile } from "node:fs/promises";

import { getLineConfiguration } from "@/lib/line/push";
import { buildRichMenu, publishRichMenu } from "@/lib/line/rich-menu";

async function main() {
  const line = getLineConfiguration();
  if (!line) throw new Error("Set LINE_CHANNEL_ACCESS_TOKEN, LINE_TARGET_USER_ID and APP_URL.");
  const { removed } = await publishRichMenu({
    accessToken: line.accessToken,
    menu: buildRichMenu({ appUrl: line.appUrl, chordsUrl: process.env.LINE_CHORDS_URL }),
    image: new Uint8Array(await readFile("assets/line/menu.png")),
  });
  console.log(`LINE menu published; ${removed} old menu(s) removed.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
