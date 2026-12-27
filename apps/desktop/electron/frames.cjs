// Runs before anything else in every page and every frame of the window. A preview of an HTML file runs what somebody else wrote. The page's own
// rules (index.html) keep it from fetching, but they know nothing of WebRTC, which speaks with any computer on its own. The window has no use for it.
//
// A frame that starts with a `javascript:` address gets by without this file. So a preview requires trusted types (html-preview.ts), and what decides
// about them there is made here, where the page can't get at it: everything goes on as usual, only such addresses don't.
const { contextBridge } = require("electron");

contextBridge.executeInMainWorld({
  func: () => {
    for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"]) delete globalThis[name];
    const same = (value) => value;
    globalThis.trustedTypes?.createPolicy("default", {
      createHTML: same,
      createScriptURL: same,
      createScript: (value, _type, sink) => (/location href|javascript:/i.test(String(sink)) ? null : value),
    });
  },
});
