import type { IncomingMessage, ServerResponse } from "node:http";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import { KanbanDB } from "./db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let db: KanbanDB;

// Parse JSON body from request
async function readJsonBody(req: IncomingMessage, maxBytes = 1024 * 1024): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        reject(new Error("payload too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const body = Buffer.concat(chunks).toString("utf-8");
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

// HTTP handler for Kanban routes
async function handleKanbanRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const pathname = url.pathname;

  // Only handle /kanban routes
  if (!pathname.startsWith("/kanban")) {
    return false;
  }

  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return true;
  }

  try {
    // Serve the UI
    if (pathname === "/kanban" || pathname === "/kanban/") {
      const uiPath = path.join(__dirname, "ui", "index.html");
      if (fs.existsSync(uiPath)) {
        const html = fs.readFileSync(uiPath, "utf-8");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(html);
      } else {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain");
        res.end("Kanban UI not found");
      }
      return true;
    }

    // API routes
    res.setHeader("Content-Type", "application/json");

    // GET /kanban/api/boards
    if (pathname === "/kanban/api/boards" && req.method === "GET") {
      const boards = db.listBoards();
      res.end(JSON.stringify(boards));
      return true;
    }

    // POST /kanban/api/boards
    if (pathname === "/kanban/api/boards" && req.method === "POST") {
      const body = await readJsonBody(req);
      const { name } = body;
      if (!name) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: "name is required" }));
        return true;
      }
      const board = db.createBoard(name);
      // Create default columns for new board
      const defaultColumns = ["Backlog", "To Do", "In Progress", "Done"];
      defaultColumns.forEach((colName, idx) => {
        db.createColumn(board.id, colName, idx);
      });
      res.end(JSON.stringify(board));
      return true;
    }

    // GET /kanban/api/boards/:id
    const boardMatch = pathname.match(/^\/kanban\/api\/boards\/(\d+)$/);
    if (boardMatch && req.method === "GET") {
      const id = parseInt(boardMatch[1], 10);
      const board = db.getBoard(id);
      if (!board) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "Board not found" }));
      } else {
        res.end(JSON.stringify(board));
      }
      return true;
    }

    // PUT /kanban/api/boards/:id
    const boardUpdateMatch = pathname.match(/^\/kanban\/api\/boards\/(\d+)$/);
    if (boardUpdateMatch && req.method === "PUT") {
      const id = parseInt(boardUpdateMatch[1], 10);
      const body = await readJsonBody(req);
      const { name } = body;
      if (!name) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: "name is required" }));
        return true;
      }
      const board = db.updateBoard(id, name);
      if (!board) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "Board not found" }));
      } else {
        res.end(JSON.stringify(board));
      }
      return true;
    }

    // DELETE /kanban/api/boards/:id
    const boardDeleteMatch = pathname.match(/^\/kanban\/api\/boards\/(\d+)$/);
    if (boardDeleteMatch && req.method === "DELETE") {
      const id = parseInt(boardDeleteMatch[1], 10);
      db.deleteBoard(id);
      res.end(JSON.stringify({ success: true }));
      return true;
    }

    // POST /kanban/api/cards
    if (pathname === "/kanban/api/cards" && req.method === "POST") {
      const body = await readJsonBody(req);
      const { column_id, title, description, due_date, labels } = body;
      if (!column_id || !title) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: "column_id and title are required" }));
        return true;
      }
      const card = db.createCard(column_id, title, description, due_date, labels);
      res.end(JSON.stringify(card));
      return true;
    }

    // PUT /kanban/api/cards/:id
    const cardUpdateMatch = pathname.match(/^\/kanban\/api\/cards\/(\d+)$/);
    if (cardUpdateMatch && req.method === "PUT") {
      const id = parseInt(cardUpdateMatch[1], 10);
      const body = await readJsonBody(req);
      const { title, description, due_date, labels } = body;
      const card = db.updateCard(id, { title, description, dueDate: due_date, labels });
      if (!card) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "Card not found" }));
      } else {
        res.end(JSON.stringify(card));
      }
      return true;
    }

    // DELETE /kanban/api/cards/:id
    const cardDeleteMatch = pathname.match(/^\/kanban\/api\/cards\/(\d+)$/);
    if (cardDeleteMatch && req.method === "DELETE") {
      const id = parseInt(cardDeleteMatch[1], 10);
      db.deleteCard(id);
      res.end(JSON.stringify({ success: true }));
      return true;
    }

    // PUT /kanban/api/cards/:id/move
    const cardMoveMatch = pathname.match(/^\/kanban\/api\/cards\/(\d+)\/move$/);
    if (cardMoveMatch && req.method === "PUT") {
      const id = parseInt(cardMoveMatch[1], 10);
      const body = await readJsonBody(req);
      const { column_id, position } = body;
      if (!column_id) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: "column_id is required" }));
        return true;
      }
      const card = db.moveCard(id, column_id, position);
      if (!card) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "Card not found" }));
      } else {
        res.end(JSON.stringify(card));
      }
      return true;
    }

    // POST /kanban/api/columns
    if (pathname === "/kanban/api/columns" && req.method === "POST") {
      const body = await readJsonBody(req);
      const { board_id, name, position } = body;
      if (!board_id || !name) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: "board_id and name are required" }));
        return true;
      }
      const column = db.createColumn(board_id, name, position);
      res.end(JSON.stringify(column));
      return true;
    }

    // PUT /kanban/api/columns/:id
    const columnUpdateMatch = pathname.match(/^\/kanban\/api\/columns\/(\d+)$/);
    if (columnUpdateMatch && req.method === "PUT") {
      const id = parseInt(columnUpdateMatch[1], 10);
      const body = await readJsonBody(req);
      const { name } = body;
      if (!name) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: "name is required" }));
        return true;
      }
      const column = db.updateColumn(id, name);
      if (!column) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "Column not found" }));
      } else {
        res.end(JSON.stringify(column));
      }
      return true;
    }

    // DELETE /kanban/api/columns/:id
    const columnDeleteMatch = pathname.match(/^\/kanban\/api\/columns\/(\d+)$/);
    if (columnDeleteMatch && req.method === "DELETE") {
      const id = parseInt(columnDeleteMatch[1], 10);
      db.deleteColumn(id);
      res.end(JSON.stringify({ success: true }));
      return true;
    }

    // 404 for unmatched API routes
    res.statusCode = 404;
    res.end(JSON.stringify({ error: "Not found" }));
    return true;

  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: err.message || "Internal server error" }));
    return true;
  }
}

// Plugin definition
const plugin = {
  id: "kanban",
  name: "Kanban Board",
  description: "Trello-like Kanban board for task management",
  configSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      dbPath: {
        type: "string",
        description: "Path to SQLite database file",
      },
    },
  },

  register(api: any) {
    const config = api.config?.plugins?.entries?.kanban?.config || {};
    const dbPath = config.dbPath || `${process.env.HOME}/.openclaw/kanban.db`;

    db = new KanbanDB(dbPath);
    api.logger.info(`[kanban] Kanban plugin activated with database at ${dbPath}`);

    // Register HTTP handler
    api.registerHttpHandler(handleKanbanRequest);

    // Register agent tools
    api.registerTool({
      name: "kanban_list_boards",
      description: "List all Kanban boards",
      parameters: { type: "object", properties: {}, required: [] },
      async execute() {
        const boards = db.listBoards();
        return { content: [{ type: "text", text: JSON.stringify(boards, null, 2) }] };
      },
    });

    api.registerTool({
      name: "kanban_list_cards",
      description: "List all cards, optionally filtered by column ID",
      parameters: {
        type: "object",
        properties: {
          column_id: { type: "number", description: "Optional column ID to filter cards" },
        },
        required: [],
      },
      async execute(_id: string, params: { column_id?: number }) {
        const cards = db.listCards(params.column_id);
        return { content: [{ type: "text", text: JSON.stringify(cards, null, 2) }] };
      },
    });

    api.registerTool({
      name: "kanban_add_card",
      description: "Add a new card to a column",
      parameters: {
        type: "object",
        properties: {
          column_id: { type: "number", description: "ID of the column" },
          title: { type: "string", description: "Title of the card" },
          description: { type: "string", description: "Optional description" },
          due_date: { type: "string", description: "Optional due date (ISO format)" },
          labels: { type: "array", items: { type: "string" }, description: "Optional labels" },
        },
        required: ["column_id", "title"],
      },
      async execute(_id: string, params: any) {
        const card = db.createCard(
          params.column_id,
          params.title,
          params.description,
          params.due_date,
          params.labels
        );
        return { content: [{ type: "text", text: `Created card: ${JSON.stringify(card, null, 2)}` }] };
      },
    });

    api.registerTool({
      name: "kanban_move_card",
      description: "Move a card to a different column",
      parameters: {
        type: "object",
        properties: {
          card_id: { type: "number", description: "ID of the card" },
          target_column_id: { type: "number", description: "ID of the target column" },
          position: { type: "number", description: "Optional position" },
        },
        required: ["card_id", "target_column_id"],
      },
      async execute(_id: string, params: any) {
        const card = db.moveCard(params.card_id, params.target_column_id, params.position);
        if (!card) return { content: [{ type: "text", text: "Card not found" }] };
        return { content: [{ type: "text", text: `Moved card: ${JSON.stringify(card, null, 2)}` }] };
      },
    });

    api.registerTool({
      name: "kanban_update_card",
      description: "Update a card's details",
      parameters: {
        type: "object",
        properties: {
          card_id: { type: "number", description: "ID of the card" },
          title: { type: "string", description: "New title" },
          description: { type: "string", description: "New description" },
          due_date: { type: "string", description: "New due date" },
          labels: { type: "array", items: { type: "string" }, description: "New labels" },
        },
        required: ["card_id"],
      },
      async execute(_id: string, params: any) {
        const card = db.updateCard(params.card_id, {
          title: params.title,
          description: params.description,
          dueDate: params.due_date,
          labels: params.labels,
        });
        if (!card) return { content: [{ type: "text", text: "Card not found" }] };
        return { content: [{ type: "text", text: `Updated card: ${JSON.stringify(card, null, 2)}` }] };
      },
    });

    api.registerTool({
      name: "kanban_delete_card",
      description: "Delete a card",
      parameters: {
        type: "object",
        properties: {
          card_id: { type: "number", description: "ID of the card" },
        },
        required: ["card_id"],
      },
      async execute(_id: string, params: { card_id: number }) {
        db.deleteCard(params.card_id);
        return { content: [{ type: "text", text: `Deleted card ${params.card_id}` }] };
      },
    });
  },
};

export default plugin;
