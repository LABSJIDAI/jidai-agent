import { fileURLToPath } from "node:url";

/**
 * The window shows one page, its own. Anything else that came into it, such as an HTML file somebody else wrote, would get what the page has:
 * the terminal, the files, the keys of the server. So nothing else comes in, and nobody else is listened to.
 * @param {string} address Where the page lies: a file of the app, or the address it is served from while it is worked on.
 */
export function createOwnPage(address) {
  const own = new URL(address);
  const file = own.protocol === "file:" ? fileURLToPath(own) : null;
  /** @param {string | null | undefined} url */
  return (url) => {
    try {
      const other = new URL(String(url));
      if (file === null) return other.origin === own.origin;
      return other.protocol === "file:" && !other.host && fileURLToPath(other) === file;
    } catch {
      return false;
    }
  };
}

/** What a page in the app's browser says by itself. All of these check who is speaking where they are heard. */
const OPEN_TO_OTHERS = /^(?:jidai:menu-overlay:dismiss|jidai:browser:escape|jidai:webmcp:.+)$/;

/**
 * Everything the main process does on request, it does for the window's own page only. Called once, before anything listens.
 * @param {import("electron").IpcMain} ipcMain
 * @param {(url: string | null | undefined) => boolean} isOwnPage
 */
export function listenToOwnPageOnly(ipcMain, isOwnPage) {
  /** @param {import("electron").IpcMainEvent | import("electron").IpcMainInvokeEvent} event */
  const trusted = (event) => {
    const frame = event.senderFrame;
    return Boolean(frame && frame.parent === null && isOwnPage(frame.url));
  };
  for (const name of /** @type {const} */ (["handle", "handleOnce"])) {
    const listen = ipcMain[name].bind(ipcMain);
    ipcMain[name] = (channel, answer) => listen(channel, OPEN_TO_OTHERS.test(channel) ? answer : (event, ...args) => {
      if (!trusted(event)) throw new Error("Only Jidai's own page may ask for this.");
      return answer(event, ...args);
    });
  }
  const on = ipcMain.on.bind(ipcMain);
  ipcMain.on = (channel, hear) => on(channel, OPEN_TO_OTHERS.test(channel) ? hear : (event, ...args) => {
    // Somebody who waits for an answer gets one, or the page would stand still.
    if (!trusted(event)) { event.returnValue = null; return; }
    hear(event, ...args);
  });
}
