#!/usr/bin/env node
import os from "os";
import fs from "fs/promises";
import path from "path";
import http from "http";
import { WebSocketServer } from "ws";
import si from "systeminformation";
import untildify from "untildify";
import { fileURLToPath } from "url";

const PORT = process.env.CONNECTOR_PORT ? Number(process.env.CONNECTOR_PORT) : 3323;
const HOST = "127.0.0.1";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function log(...args) {
  // Minimal logging to console
  console.log("[connector]", ...args);
}

function ok(id, result) {
  return JSON.stringify({ id, ok: true, result });
}
function err(id, error) {
  return JSON.stringify({ id, ok: false, error: String(error) });
}

function resolvePath(p) {
  if (!p) return null;
  const expanded = untildify(p);
  return path.resolve(expanded);
}

async function listDir(dir) {
  const full = resolvePath(dir || "~");
  const entries = await fs.readdir(full, { withFileTypes: true });
  return entries.map((e) => ({
    name: e.name,
    type: e.isDirectory() ? "dir" : e.isFile() ? "file" : "other",
  }));
}

async function readTextFile(filePath, limit = 200_000) {
  const full = resolvePath(filePath);
  const stat = await fs.stat(full);
  if (stat.size > limit) {
    const fd = await fs.open(full, "r");
    const buf = Buffer.alloc(4096);
    await fd.read(buf, 0, 4096, 0);
    await fd.close();
    return `FILE_TOO_LARGE(${stat.size}). First 4KB:\n` + buf.toString("utf-8");
  }
  const content = await fs.readFile(full, "utf-8");
  return content;
}

async function writeTextFile(filePath, content) {
  const full = resolvePath(filePath);
  const dir = path.dirname(full);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(full, content ?? "", "utf-8");
  return { wrote: full, bytes: Buffer.byteLength(content ?? "", "utf-8") };
}

async function getOSInfo() {
  const [osInfo, cpu, mem] = await Promise.all([si.osInfo(), si.cpu(), si.mem()]);
  return {
    platform: os.platform(),
    release: os.release(),
    arch: os.arch(),
    username: os.userInfo().username,
    homedir: os.homedir(),
    hostname: os.hostname(),
    osInfo,
    cpu: { manufacturer: cpu.manufacturer, brand: cpu.brand, cores: cpu.cores, speed: cpu.speed },
    mem: { total: mem.total, free: mem.free, used: mem.used },
  };
}

const SAFE_COMMANDS = new Set(["getOSInfo", "listDir", "readTextFile", "writeTextFile", "echo"]);

function validateMessage(obj) {
  if (!obj || typeof obj !== "object") throw new Error("Invalid payload");
  if (!obj.type || typeof obj.type !== "string") throw new Error("Missing type");
  if (!obj.id) obj.id = String(Date.now());
  if (!SAFE_COMMANDS.has(obj.type)) throw new Error("Command not allowed");
}

async function handleCommand(obj) {
  switch (obj.type) {
    case "getOSInfo":
      return await getOSInfo();
    case "listDir":
      return await listDir(obj.path);
    case "readTextFile":
      return await readTextFile(obj.path);
    case "writeTextFile":
      return await writeTextFile(obj.path, obj.content ?? "");
    case "echo":
      return { echo: obj.text ?? "" };
    default:
      throw new Error("Unsupported command");
  }
}

// Create a minimal HTTP server to upgrade to WebSocket
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Desktop connector is running.\n");
});

const wss = new WebSocketServer({ noServer: true });
wss.on("connection", (ws, req) => {
  log("client connected");
  ws.on("message", async (data) => {
    let obj;
    try {
      obj = JSON.parse(String(data));
      validateMessage(obj);
    } catch (e) {
      ws.send(err("unknown", e.message));
      return;
    }
    try {
      const result = await handleCommand(obj);
      ws.send(ok(obj.id, result));
    } catch (e) {
      ws.send(err(obj.id, e.message || String(e)));
    }
  });
  ws.on("close", () => log("client disconnected"));
});

server.on("upgrade", (req, socket, head) => {
  // Accept all upgrade requests on /
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

server.listen(PORT, HOST, () => {
  log(`listening on ws://${HOST}:${PORT}`);
});

