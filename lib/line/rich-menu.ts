/** Marks the menus this project made, so replacing one never deletes another. */
const MENU_NAME = "personal-feed";
const API = "https://api.line.me/v2/bot";

const WIDTH = 2500;
const HEIGHT = 1686;
/** Bottom edge of the 今天 picture in assets/line/menu.png; the five icons are below it. */
const TOP_HEIGHT = 1000;

/** LINE opens the link in the phone's browser, where the owner is already signed in. */
export function externalLink(url: string): string {
  const link = new URL(url);
  link.searchParams.set("openExternalBrowser", "1");
  return link.toString();
}

/** The tap areas over assets/line/menu.png. */
export function buildRichMenu({ appUrl, chordsUrl }: { appUrl: string; chordsUrl?: string }) {
  const page = (path: string) => new URL(path, appUrl).toString();
  const icons = [
    { label: "收藏", url: page("/library") },
    { label: "工具", url: page("/tools") },
    { label: "筆記", url: page("/notes") },
    { label: "新聞", url: page("/news") },
    { label: "和弦", url: chordsUrl || page("/library?topic=music_guitar") },
  ];
  const width = WIDTH / icons.length;
  const action = (label: string, url: string) => ({ type: "uri", label, uri: externalLink(url) });
  return {
    size: { width: WIDTH, height: HEIGHT },
    selected: true,
    name: MENU_NAME,
    chatBarText: "選單",
    areas: [
      { bounds: { x: 0, y: 0, width: WIDTH, height: TOP_HEIGHT }, action: action("今天", page("/")) },
      ...icons.map(({ label, url }, index) => ({
        bounds: { x: index * width, y: TOP_HEIGHT, width, height: HEIGHT - TOP_HEIGHT },
        action: action(label, url),
      })),
    ],
  };
}

/**
 * Puts the menu in the chat, then removes the versions it replaces. LINE cannot
 * change the picture of an existing menu, so each run makes a new one. The old
 * menu stays in place until the new one is the default.
 */
export async function publishRichMenu(
  { accessToken, menu, image }: { accessToken: string; menu: ReturnType<typeof buildRichMenu>; image: Uint8Array<ArrayBuffer> },
  fetchImplementation: typeof fetch = fetch,
): Promise<{ removed: number }> {
  const call = async (step: string, method: string, url: string, body?: BodyInit, contentType = "application/json") => {
    const response = await fetchImplementation(url, {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, ...(body ? { "Content-Type": contentType } : {}) },
      body,
    });
    if (!response.ok) throw new Error(`LINE menu: ${step} failed with HTTP ${response.status}.`);
    return response.json();
  };

  const { richmenus } = (await call("list", "GET", `${API}/richmenu/list`)) as { richmenus: { richMenuId: string; name: string }[] };
  const { richMenuId } = (await call("create", "POST", `${API}/richmenu`, JSON.stringify(menu))) as { richMenuId: string };
  await call("image upload", "POST", `https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, image, "image/png");
  await call("set default", "POST", `${API}/user/all/richmenu/${richMenuId}`);

  const replaced = richmenus.filter((existing) => existing.name === MENU_NAME);
  for (const old of replaced) await call("delete old", "DELETE", `${API}/richmenu/${old.richMenuId}`);
  return { removed: replaced.length };
}
