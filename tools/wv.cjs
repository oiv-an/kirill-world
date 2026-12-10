// Debug: run JS inside the tablet WebView via DevTools.
// Usage: node tools/wv.cjs "<js-expression>" [shot.png]
// Requires a debug APK and connected adb.
const { execSync } = require("child_process");
const WebSocket = require("ws");
const fs = require("fs");

const SERIAL = "8614XCCEBK00002774";
const adb = (c) => execSync(`adb -s ${SERIAL} ${c}`).toString().trim();

(async () => {
  const pid = adb("shell pidof ru.ivol.kidtube");
  adb(`forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
  const list = await (await fetch("http://127.0.0.1:9333/json")).json();
  const page = list.find((p) => p.url.includes("player.html")) || list[0];
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.on("open", () => {
    ws.send(
      JSON.stringify({
        id: 1,
        method: "Runtime.evaluate",
        params: {
          expression: process.argv[2] || "location.href",
          returnByValue: true,
        },
      }),
    );
  });
  ws.on("message", (d) => {
    const m = JSON.parse(d);
    if (m.id === 1) {
      console.log(
        JSON.stringify(
          m.result.result.value ?? m.result.result.description ?? m.result,
        ),
      );
      if (process.argv[3]) {
        ws.send(
          JSON.stringify({
            id: 2,
            method: "Page.captureScreenshot",
            params: { format: "png" },
          }),
        );
      } else process.exit(0);
    }
    if (m.id === 2) {
      fs.writeFileSync(process.argv[3], Buffer.from(m.result.data, "base64"));
      console.log("shot:", process.argv[3]);
      process.exit(0);
    }
  });
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
