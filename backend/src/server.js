import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const boards = new Map();

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "collabboard-api" }));

app.get("/api/boards/:id", (req, res) => {
  res.json(boards.get(req.params.id) || { id: req.params.id, title: "Nowa tablica", elements: [] });
});

app.put("/api/boards/:id", (req, res) => {
  const board = { id: req.params.id, title: req.body.title || "Nowa tablica", elements: req.body.elements || [], updatedAt: new Date().toISOString() };
  boards.set(req.params.id, board);
  res.json(board);
});

const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (socket, request) => {
  const url = new URL(request.url || "/", "http://localhost");
  const boardId = url.searchParams.get("board") || "default";
  socket.boardId = boardId;

  socket.on("message", (raw) => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN && client !== socket && client.boardId === boardId) {
        client.send(raw.toString());
      }
    }
  });
});

const port = Number(process.env.PORT || 4000);
server.listen(port, "0.0.0.0", () => console.log(`CollabBoard API listening on ${port}`));
