import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

export interface Board {
  id: number;
  name: string;
  created_at: string;
}

export interface Column {
  id: number;
  board_id: number;
  name: string;
  position: number;
  created_at: string;
}

export interface Card {
  id: number;
  column_id: number;
  title: string;
  description: string | null;
  position: number;
  due_date: string | null;
  labels: string | null;
  created_at: string;
  updated_at: string;
}

export interface ColumnWithCards extends Column {
  cards: Card[];
}

export interface BoardWithColumns extends Board {
  columns: ColumnWithCards[];
}

function expandPath(p: string): string {
  if (p.startsWith("~/")) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

export class KanbanDB {
  private dbPath: string;

  constructor(dbPath: string = "~/.openclaw/kanban.db") {
    this.dbPath = expandPath(dbPath);
    this.init();
  }

  private query<T>(sql: string): T[] {
    // Use .mode json and proper formatting
    const input = `.mode json\n${sql.trim()}\n`;
    try {
      const result = execSync(`sqlite3 "${this.dbPath}"`, {
        input,
        encoding: "utf-8",
        maxBuffer: 10 * 1024 * 1024,
      });
      const trimmed = result.trim();
      if (!trimmed || trimmed === "[]") return [];
      return JSON.parse(trimmed) as T[];
    } catch (e: any) {
      if (e.stdout) {
        const trimmed = e.stdout.trim();
        if (!trimmed || trimmed === "[]") return [];
        try {
          return JSON.parse(trimmed) as T[];
        } catch {
          return [];
        }
      }
      return [];
    }
  }

  private run(sql: string): void {
    execSync(`sqlite3 "${this.dbPath}"`, {
      input: sql.trim() + "\n",
      encoding: "utf-8",
    });
  }

  private init(): void {
    // Ensure directory exists
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const schema = `
CREATE TABLE IF NOT EXISTS boards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS columns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board_id INTEGER REFERENCES boards(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  column_id INTEGER REFERENCES columns(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  position INTEGER NOT NULL,
  due_date DATETIME,
  labels TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
`;

    this.run(schema);

    // Create default board if none exists
    const boards = this.query<Board>("SELECT * FROM boards LIMIT 1;");
    if (boards.length === 0) {
      this.createDefaultBoard();
    }
  }

  private createDefaultBoard(): void {
    this.run("INSERT INTO boards (name) VALUES ('My Board');");

    const boards = this.query<Board>("SELECT id FROM boards ORDER BY id DESC LIMIT 1;");
    if (boards.length === 0) return;
    const boardId = boards[0].id;

    const defaultColumns = ["Backlog", "To Do", "In Progress", "Done"];
    defaultColumns.forEach((name, idx) => {
      this.run(`INSERT INTO columns (board_id, name, position) VALUES (${boardId}, '${name}', ${idx});`);
    });

    // Add sample cards
    const columns = this.query<Column>(`SELECT id, name FROM columns WHERE board_id = ${boardId} ORDER BY position;`);
    if (columns.length >= 4) {
      // Backlog
      this.run(`INSERT INTO cards (column_id, title, description, position) VALUES (${columns[0].id}, 'Research competitors', 'Look at what others are doing', 0);`);
      // To Do
      this.run(`INSERT INTO cards (column_id, title, description, position) VALUES (${columns[1].id}, 'Design mockups', 'Create initial wireframes', 0);`);
      this.run(`INSERT INTO cards (column_id, title, description, position) VALUES (${columns[1].id}, 'Setup project', 'Initialize repo and tools', 1);`);
      // In Progress
      this.run(`INSERT INTO cards (column_id, title, description, position) VALUES (${columns[2].id}, 'Build Kanban plugin', 'OpenClaw Kanban board', 0);`);
    }
  }

  // Board operations
  listBoards(): Board[] {
    return this.query<Board>("SELECT * FROM boards ORDER BY created_at;");
  }

  getBoard(id: number): BoardWithColumns | null {
    const boards = this.query<Board>(`SELECT * FROM boards WHERE id = ${id};`);
    if (boards.length === 0) return null;

    const board = boards[0];
    const columns = this.query<Column>(
      `SELECT * FROM columns WHERE board_id = ${id} ORDER BY position;`
    );

    const columnsWithCards: ColumnWithCards[] = columns.map((col) => {
      const cards = this.query<Card>(
        `SELECT * FROM cards WHERE column_id = ${col.id} ORDER BY position;`
      );
      return { ...col, cards };
    });

    return { ...board, columns: columnsWithCards };
  }

  createBoard(name: string): Board {
    this.run(`INSERT INTO boards (name) VALUES ('${name.replace(/'/g, "''")}');`);
    const boards = this.query<Board>("SELECT * FROM boards ORDER BY id DESC LIMIT 1;");
    return boards[0];
  }

  updateBoard(id: number, name: string): Board | null {
    this.run(`UPDATE boards SET name = '${name.replace(/'/g, "''")}' WHERE id = ${id};`);
    const boards = this.query<Board>(`SELECT * FROM boards WHERE id = ${id};`);
    return boards[0] || null;
  }

  deleteBoard(id: number): void {
    // Delete all cards in all columns of this board
    this.run(`DELETE FROM cards WHERE column_id IN (SELECT id FROM columns WHERE board_id = ${id});`);
    // Delete all columns
    this.run(`DELETE FROM columns WHERE board_id = ${id};`);
    // Delete the board
    this.run(`DELETE FROM boards WHERE id = ${id};`);
  }

  // Column operations
  createColumn(boardId: number, name: string, position?: number): Column {
    const pos = position ?? this.getNextColumnPosition(boardId);
    this.run(`INSERT INTO columns (board_id, name, position) VALUES (${boardId}, '${name.replace(/'/g, "''")}', ${pos});`);
    const columns = this.query<Column>("SELECT * FROM columns ORDER BY id DESC LIMIT 1;");
    return columns[0];
  }

  private getNextColumnPosition(boardId: number): number {
    const result = this.query<{ maxPos: number | null }>(
      `SELECT MAX(position) as maxPos FROM columns WHERE board_id = ${boardId};`
    );
    return (result[0]?.maxPos ?? -1) + 1;
  }

  updateColumn(id: number, name: string): Column | null {
    this.run(`UPDATE columns SET name = '${name.replace(/'/g, "''")}' WHERE id = ${id};`);
    const columns = this.query<Column>(`SELECT * FROM columns WHERE id = ${id};`);
    return columns[0] || null;
  }

  deleteColumn(id: number): void {
    this.run(`DELETE FROM cards WHERE column_id = ${id};`);
    this.run(`DELETE FROM columns WHERE id = ${id};`);
  }

  // Card operations
  listCards(columnId?: number): Card[] {
    if (columnId !== undefined) {
      return this.query<Card>(
        `SELECT * FROM cards WHERE column_id = ${columnId} ORDER BY position;`
      );
    }
    return this.query<Card>("SELECT * FROM cards ORDER BY column_id, position;");
  }

  getCard(id: number): Card | null {
    const cards = this.query<Card>(`SELECT * FROM cards WHERE id = ${id};`);
    return cards[0] || null;
  }

  createCard(
    columnId: number,
    title: string,
    description?: string,
    dueDate?: string,
    labels?: string[]
  ): Card {
    const pos = this.getNextCardPosition(columnId);
    const desc = description ? `'${description.replace(/'/g, "''")}'` : "NULL";
    const due = dueDate ? `'${dueDate}'` : "NULL";
    const lbls = labels ? `'${JSON.stringify(labels).replace(/'/g, "''")}'` : "NULL";

    this.run(`INSERT INTO cards (column_id, title, description, position, due_date, labels) VALUES (${columnId}, '${title.replace(/'/g, "''")}', ${desc}, ${pos}, ${due}, ${lbls});`);

    const cards = this.query<Card>("SELECT * FROM cards ORDER BY id DESC LIMIT 1;");
    return cards[0];
  }

  private getNextCardPosition(columnId: number): number {
    const result = this.query<{ maxPos: number | null }>(
      `SELECT MAX(position) as maxPos FROM cards WHERE column_id = ${columnId};`
    );
    return (result[0]?.maxPos ?? -1) + 1;
  }

  updateCard(
    id: number,
    updates: {
      title?: string;
      description?: string;
      dueDate?: string | null;
      labels?: string[];
    }
  ): Card | null {
    const sets: string[] = [];
    if (updates.title !== undefined) {
      sets.push(`title = '${updates.title.replace(/'/g, "''")}'`);
    }
    if (updates.description !== undefined) {
      sets.push(`description = '${updates.description.replace(/'/g, "''")}'`);
    }
    if (updates.dueDate !== undefined) {
      sets.push(updates.dueDate ? `due_date = '${updates.dueDate}'` : "due_date = NULL");
    }
    if (updates.labels !== undefined) {
      sets.push(`labels = '${JSON.stringify(updates.labels).replace(/'/g, "''")}'`);
    }
    sets.push("updated_at = CURRENT_TIMESTAMP");

    if (sets.length > 0) {
      this.run(`UPDATE cards SET ${sets.join(", ")} WHERE id = ${id};`);
    }

    return this.getCard(id);
  }

  moveCard(cardId: number, targetColumnId: number, position?: number): Card | null {
    const card = this.getCard(cardId);
    if (!card) return null;

    const pos = position ?? this.getNextCardPosition(targetColumnId);

    // If moving within same column, reorder
    if (card.column_id === targetColumnId && position !== undefined) {
      // Shift cards to make room
      this.run(`UPDATE cards SET position = position + 1 WHERE column_id = ${targetColumnId} AND position >= ${pos} AND id != ${cardId};`);
    }

    this.run(`UPDATE cards SET column_id = ${targetColumnId}, position = ${pos}, updated_at = CURRENT_TIMESTAMP WHERE id = ${cardId};`);

    return this.getCard(cardId);
  }

  deleteCard(id: number): void {
    this.run(`DELETE FROM cards WHERE id = ${id};`);
  }
}
