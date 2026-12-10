// Send a command to the tablet: node tools/ws-cmd.cjs '{"type":"session.start","minutes":2}' [IP]
const WebSocket = require("ws");
const ip = process.argv[3] || "192.168.1.124";
const ws = new WebSocket(`ws://${ip}:8080/ws`);
ws.on("open", () => {
  ws.send(JSON.stringify({ type: "hello", role: "parent" }));
  setTimeout(() => ws.send(process.argv[2]), 300);
  setTimeout(() => process.exit(0), 1500);
});
ws.on("message", (m) => {
  const s = m.toString();
  if (!s.includes("collection.sync")) console.log(s.slice(0, 300));
});
ws.on("error", (e) => {
  console.error(e.message);
  process.exit(1);
});
