const express = require("express");
const sqlite3 = require("sqlite3").verbose();
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");
const rateLimit = require("express-rate-limit");
require("dotenv").config();

const fs = require("fs");

const docs = JSON.parse(
  fs.readFileSync("./docs.json", "utf-8")
);
const app = express();
app.use(cors());
app.use(express.json());

// Rate limiting
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
});
app.use(limiter);

// SQLite setup
const db = new sqlite3.Database("./database.sqlite");

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT,
      role TEXT,
      content TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
});



// Helper: Find answer in docs
function findAnswer(question) {
  const lower = question.toLowerCase();
  for (let doc of docs) {
    if (lower.includes("password") && doc.title === "Reset Password") {
      return doc.content;
    }
    if (lower.includes("refund") && doc.title === "Refund Policy") {
      return doc.content;
    }
  }
  return null;
}

// Chat endpoint
app.post("/api/chat", (req, res) => {
  const { sessionId, message } = req.body;

  if (!sessionId || !message) {
    return res.status(400).json({ error: "sessionId and message required" });
  }

  db.run(
    `INSERT INTO sessions (id) VALUES (?) ON CONFLICT(id) DO NOTHING`,
    [sessionId]
  );

  db.run(
    `INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)`,
    [sessionId, "user", message]
  );

  const answer = findAnswer(message);

  const reply = answer
    ? answer
    : "Sorry, I don’t have information about that.";

  db.run(
    `INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)`,
    [sessionId, "assistant", reply]
  );

  res.json({
    reply,
    tokensUsed: 0
  });
});

// Fetch conversation
app.get("/api/conversations/:sessionId", (req, res) => {
  const { sessionId } = req.params;

  db.all(
    `SELECT role, content, created_at FROM messages WHERE session_id = ? ORDER BY created_at ASC`,
    [sessionId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: "DB error" });
      res.json(rows);
    }
  );
});

// List sessions
app.get("/api/sessions", (req, res) => {
  db.all(
    `SELECT id, updated_at FROM sessions ORDER BY updated_at DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: "DB error" });
      res.json(rows);
    }
  );
});

const PORT = 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});