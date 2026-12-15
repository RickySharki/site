#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, unlinkSync } from "node:fs";
import { connect, createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const version = "0.1.0";
const source = "https://wuse.dev/llms-full.txt";
const directory = join(homedir(), ".wuse-cli");
const socketPath = join(directory, "v1.sock");
const script = fileURLToPath(import.meta.url);
const help = `wuse-cli ${version} · macOS / Linux · Node 22.12+
  node wuse-cli.mjs search BYOA [--json]
  node wuse-cli.mjs daemon start|status|stop
  node wuse-cli.mjs mcp-config
  node wuse-cli.mjs mcp
Search starts a local daemon on demand. It downloads only ${source}.
Queries stay local. Memory cache: 5 minutes. Idle shutdown: 10 minutes.`;

let snapshot;
let loading;
async function load() {
  const response = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (!text.startsWith("# Ricky") || text.length > 100000) throw new Error("Unexpected profile");
  const sections = text.split(/^#{2,3} /m).slice(1).flatMap(section => {
    const [title, ...lines] = section.trim().split("\n");
    const body = lines.join("\n").trim();
    return body && title !== "Retrieval Index" ? [{ title, body }] : [];
  });
  return { sections, fetchedAt: Date.now(), sha256: createHash("sha256").update(text).digest("hex") };
}

function valid(query) {
  return typeof query === "string" && query.trim().length > 0 && query.length <= 120;
}

async function search(query) {
  const cached = snapshot && Date.now() - snapshot.fetchedAt < 300000;
  if (!cached) {
    loading ??= load().finally(() => { loading = undefined; });
    snapshot = await loading;
  }
  const term = query.trim().toLowerCase();
  const score = section => Number(section.title.toLowerCase().includes(term)) * 2 +
    Number(section.body.toLowerCase().includes(term));
  const matches = snapshot.sections.filter(score).sort((left, right) => score(right) - score(left)).slice(0, 6);
  return { source, sha256: snapshot.sha256, fetchedAt: new Date(snapshot.fetchedAt).toISOString(),
    cached: Boolean(cached), matches };
}

function readLine(socket) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    socket.setTimeout(12000, () => socket.destroy(new Error("Daemon timeout")));
    socket.once("error", reject);
    socket.once("close", () => reject(new Error("Daemon disconnected")));
    socket.setEncoding("utf8").on("data", chunk => {
      buffer += chunk;
      if (buffer.length > 256000) return socket.destroy(new Error("Message too large"));
      if (buffer.includes("\n")) {
        socket.pause();
        try { resolve(JSON.parse(buffer.split("\n", 1)[0])); }
        catch (error) { reject(error); }
      }
    });
  });
}

function serve() {
  process.umask(0o077);
  let searches = 0;
  const shutdown = () => {
    clearTimeout(timer);
    server.close();
  };
  const timer = setTimeout(shutdown, 600000);
  const server = createServer(async socket => {
    try {
      const { action, query } = await readLine(socket);
      timer.refresh();
      let result;
      if (action === "status") {
        result = { status: "running", version, pid: process.pid, searches, uptime: Math.floor(process.uptime()) };
      } else if (action === "stop") {
        result = { status: "stopped" };
        shutdown();
      } else if (action === "search" && valid(query)) {
        result = await search(query);
        searches++;
      } else throw new Error("Invalid request");
      socket.end(JSON.stringify(result) + "\n");
    } catch (error) {
      socket.end(JSON.stringify({ error: error.message }) + "\n");
    }
  });
  server.once("error", error => {
    clearTimeout(timer);
    if (error.code !== "EADDRINUSE") throw error;
  });
  server.listen(socketPath);
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

async function request(action, query) {
  const socket = connect(socketPath);
  try {
    const response = readLine(socket);
    socket.write(JSON.stringify({ action, query }) + "\n");
    const result = await response;
    if (result.error) throw new Error(result.error);
    return result;
  } finally {
    socket.destroy();
  }
}

async function run(action, query) {
  const operation = action === "start" ? "status" : action;
  const previous = lstatSync(socketPath, { throwIfNoEntry: false });
  try { return await request(operation, query); }
  catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
    if (error.code === "ECONNREFUSED" && previous?.isSocket() &&
        lstatSync(socketPath, { throwIfNoEntry: false })?.ino === previous.ino) unlinkSync(socketPath);
    if (action === "status" || action === "stop") return { status: "stopped" };
  }
  const child = spawn(process.execPath, [script, "_serve"], { detached: true, stdio: "ignore", cwd: directory });
  child.unref();
  for (let attempt = 0; attempt < 40; attempt++) {
    await delay(50);
    try { return await request(operation, query); }
    catch (error) {
      if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
    }
  }
  throw new Error("Could not start daemon");
}

const tool = {
  name: "search_ricky",
  description: "Find a keyword in Ricky's public portfolio. Returns excerpts, source and content hash.",
  inputSchema: { type: "object", properties: { query: { type: "string", minLength: 1, maxLength: 120 } },
    required: ["query"], additionalProperties: false },
  annotations: { readOnlyHint: true },
};

async function mcp() {
  let ready = false;
  for await (const line of createInterface({ input: process.stdin })) {
    let message;
    try { message = JSON.parse(line); } catch {}
    const { id, method, params } = message ?? {};
    const send = payload => console.log(JSON.stringify({ jsonrpc: "2.0", id: id ?? null, ...payload }));
    const fail = (code, reason) => send({ error: { code, message: reason } });
    if (!message) fail(-32700, "Parse error");
    else if (message.jsonrpc !== "2.0" || typeof method !== "string") fail(-32600, "Invalid request");
    else if (id === undefined) continue;
    else if (method === "initialize") {
      ready = true;
      send({ result: { protocolVersion: "2025-06-18", capabilities: { tools: {} },
        serverInfo: { name: "wuse-cli", version } } });
    } else if (method === "ping") send({ result: {} });
    else if (!ready) fail(-32600, "Initialize first");
    else if (method === "tools/list") send({ result: { tools: [tool] } });
    else if (method === "tools/call") {
      const query = params?.arguments?.query;
      if (params?.name !== tool.name || !valid(query) || Object.keys(params.arguments).length !== 1) {
        fail(-32602, "Expected search_ricky with a query of 1–120 characters");
        continue;
      }
      try {
        const result = await run("search", query);
        send({ result: { content: [{ type: "text", text: JSON.stringify(result) }] } });
      } catch (error) {
        send({ result: { isError: true, content: [{ type: "text", text: error.message }] } });
      }
    } else fail(-32601, "Unknown method");
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "--help") return console.log(help);
  if (command === "mcp-config") {
    return console.log(JSON.stringify({ mcpServers: { wuse: { command: process.execPath, args: [script, "mcp"] } } }, null, 2));
  }
  if (!["darwin", "linux"].includes(process.platform)) throw new Error("Use macOS or Linux");
  if (Buffer.byteLength(socketPath) > 102) throw new Error("Home path too long for a Unix socket");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) {
    throw new Error("Expected a private ~/.wuse-cli directory owned by this user (0700)");
  }
  if (command === "_serve") return serve();
  if (command === "mcp") return mcp();
  if (command === "daemon" && ["start", "status", "stop"].includes(args[0])) {
    return console.log(JSON.stringify(await run(args[0])));
  }
  if (command !== "search") throw new Error(help);
  const json = args.at(-1) === "--json";
  const query = (json ? args.slice(0, -1) : args).join(" ");
  if (!valid(query)) throw new Error("Enter a keyword of 1–120 characters");
  const result = await run("search", query);
  if (json) return console.log(JSON.stringify(result));
  console.log(`${result.matches.length} matches · ${result.cached ? "cache" : "live"} · ${source}`);
  for (const match of result.matches) console.log(`\n${match.title}\n${match.body}`);
}

main().catch(error => {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
});
