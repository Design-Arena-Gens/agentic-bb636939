/* eslint-disable react/no-unescaped-entities */
"use client";
import { useEffect, useMemo, useRef, useState } from "react";

const DEFAULT_PORT = 3323;
const DEFAULT_URL = `ws://localhost:${DEFAULT_PORT}`;

function useConnector() {
  const socketRef = useRef(null);
  const [status, setStatus] = useState("disconnected");
  const [lastError, setLastError] = useState("");
  const [messages, setMessages] = useState([]);

  useEffect(() => {
    let ws;
    function connect() {
      setLastError("");
      setStatus("connecting");
      ws = new WebSocket(DEFAULT_URL);
      socketRef.current = ws;
      ws.onopen = () => setStatus("connected");
      ws.onclose = () => setStatus("disconnected");
      ws.onerror = (e) => {
        setLastError("??? ?? ????? ?? ??????? ????. ????? ???? ???? ?? ?? ????? ????.");
      };
      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          setMessages((prev) => [...prev, { direction: "in", ...data }]);
        } catch {
          setMessages((prev) => [...prev, { direction: "in", raw: evt.data }]);
        }
      };
    }
    connect();
    return () => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.close();
    };
  }, []);

  const send = (obj) => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setLastError("????? ?????? ????.");
      return;
    }
    const payload = JSON.stringify(obj);
    ws.send(payload);
    setMessages((prev) => [...prev, { direction: "out", ...obj }]);
  };

  return { status, lastError, messages, send };
}

function PersianBadge({ status }) {
  const color = status === "connected" ? "#16a34a" : status === "connecting" ? "#f59e0b" : "#ef4444";
  const text =
    status === "connected"
      ? "????"
      : status === "connecting"
      ? "?? ??? ?????"
      : "???";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "6px 10px",
        borderRadius: 999,
        background: "#0f172a",
        color: "white",
        fontSize: 12,
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: 999,
          background: color,
          display: "inline-block",
        }}
      />
      ?????: {text}
    </span>
  );
}

const SAMPLE_COMMANDS = [
  { title: "??????? ?????", action: { id: "sysinfo-" + Date.now(), type: "getOSInfo" } },
  { title: "????? ???? ????", action: { id: "ls-" + Date.now(), type: "listDir", path: "~" } },
  { title: "?????? ???? ????? /etc/hostname", action: { id: "read-" + Date.now(), type: "readTextFile", path: "/etc/hostname" } },
];

export default function Home() {
  const { status, lastError, messages, send } = useConnector();
  const [input, setInput] = useState("");

  const parsedMessages = useMemo(() => {
    return messages.map((m, idx) => {
      if (m.direction === "in" && m.result) {
        return { key: idx, role: "connector", text: JSON.stringify(m.result, null, 2) };
      }
      if (m.direction === "in" && m.error) {
        return { key: idx, role: "error", text: m.error };
      }
      if (m.direction === "out") {
        return { key: idx, role: "you", text: JSON.stringify({ type: m.type, ...("path" in m ? { path: m.path } : {}) }) };
      }
      return { key: idx, role: "log", text: JSON.stringify(m) };
    });
  }, [messages]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;
    const cmd = interpret(trimmed);
    send(cmd);
    setInput("");
  };

  return (
    <main className="container">
      <header className="header">
        <h1>?????? ?????? ?????? ?? ??????</h1>
        <PersianBadge status={status} />
      </header>
      <section className="card">
        <h2>??????? ?????????? ??????? ????</h2>
        <ol>
          <li>?? ??????? ?????? ????? ??? ?? ???? ????:</li>
        </ol>
        <pre className="pre">
{`npm --prefix connector install
node connector/index.js`}
        </pre>
        <p>?? ?? ????? ??? ???? ?? ??? ?????? ?? ??????? ???? ??? <code>ws://localhost:3323</code> ???? ??????.</p>
        {lastError && <p className="error">{lastError}</p>}
      </section>
      <section className="card">
        <h2>??????? ?????</h2>
        <div className="samples">
          {SAMPLE_COMMANDS.map((c, i) => (
            <button key={i} className="btn" onClick={() => send({ ...c.action, id: c.action.id + "-" + i })}>
              {c.title}
            </button>
          ))}
        </div>
      </section>
      <section className="card">
        <h2>????? ? ?????</h2>
        <div className="messages">
          {parsedMessages.map((m) => (
            <div key={m.key} className={`msg ${m.role}`}>
              <div className="role">{m.role === "you" ? "???" : m.role === "connector" ? "???????" : m.role === "error" ? "???" : "????"}</div>
              <pre>{m.text}</pre>
            </div>
          ))}
        </div>
        <form onSubmit={handleSubmit} className="inputRow">
          <input
            className="textInput"
            placeholder="?????: ???? /tmp ?? ???? ??"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="btn" type="submit">?????</button>
        </form>
        <p className="hint">??????: ????????? ?? ????? ????? ???? ????? ????? ???? ????? ?? ?? ?? ????? ????? ??????.</p>
      </section>
      <footer className="footer">
        <a href="https://vercel.com" target="_blank" rel="noreferrer">Deploy on Vercel</a>
      </footer>
    </main>
  );
}

function interpret(text) {
  // ultra-light Persian command interpreter
  const t = text.replaceAll("?", "?").replaceAll("?", "?").toLowerCase();
  if (t.includes("??????? ?????") || t.includes("?????") || t.includes("os")) {
    return { id: "sysinfo-" + Date.now(), type: "getOSInfo" };
  }
  if (t.startsWith("ls ") || t.startsWith("list ") || t.includes("????") || t.includes("????")) {
    const path = extractPath(t) || "~";
    return { id: "ls-" + Date.now(), type: "listDir", path };
  }
  if (t.startsWith("cat ") || t.includes("?????") || t.includes("??????") || t.includes("read")) {
    const path = extractPath(t);
    return { id: "read-" + Date.now(), type: "readTextFile", path };
  }
  if (t.startsWith("write ") || t.includes("?????") || t.includes("?????")) {
    const [path, content] = extractWriteArgs(t);
    return { id: "write-" + Date.now(), type: "writeTextFile", path, content };
  }
  return { id: "echo-" + Date.now(), type: "echo", text };
}

function extractPath(t) {
  // crude path extraction: after keywords or between quotes
  const quote = t.match(/"(.*?)"|'(.*?)'/);
  if (quote) return quote[1] || quote[2];
  const parts = t.split(/\s+/);
  for (const p of parts) {
    if (p.startsWith("/") || p.startsWith("~")) return p;
  }
  return null;
}

function extractWriteArgs(t) {
  // expect: write "<path>" "<content>"
  const allQuotes = [...t.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] || m[2]);
  if (allQuotes.length >= 2) return [allQuotes[0], allQuotes[1]];
  return [extractPath(t) || "~/assistant-output.txt", t.replace(/^write\s+/i, "")];
}

