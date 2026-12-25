"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createOrRegisterBoard, saveOwnerToken } from "@/services/api";

type Board = { id: string; title: string; updatedAt: string };

export default function HomePage() {
  const router = useRouter();
  const [boards, setBoards] = useState<Board[]>([]);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("collabboard_boards") || "[]");
      setBoards(Array.isArray(stored) ? stored : []);
    } catch {
      localStorage.removeItem("collabboard_boards");
      setBoards([]);
    }
  }, []);

  async function createBoard() {
    const id = crypto.randomUUID();
    const board = { id, title: "Nowa tablica", updatedAt: new Date().toISOString() };
    const next = [board, ...boards];
    localStorage.setItem("collabboard_boards", JSON.stringify(next));
    try {
      const created = await createOrRegisterBoard({ id, title: board.title });
      saveOwnerToken(created.id, created.ownerToken);
    } catch {
      // Backend may be offline; CanvasBoard will register on reconnect
    }
    router.push(`/board/${id}`);
  }

  return (
    <main className="home-shell">
      <header className="home-header">
        <div className="brand"><span className="brand-mark">CB</span><span>CollabBoard</span></div>
        <button className="avatar" aria-label="Ustawienia konta">M</button>
      </header>
      <section className="home-content">
        <div className="welcome-row">
          <div><p className="eyebrow">Workspace</p><h1>Moje tablice</h1></div>
          <button className="primary-button" onClick={createBoard}>＋ Utwórz nową tablicę</button>
        </div>
        {boards.length === 0 ? (
          <button className="empty-card" onClick={createBoard}>
            <span className="empty-icon">＋</span><strong>Utwórz pierwszą tablicę</strong><small>Rysuj, planuj i pracuj razem</small>
          </button>
        ) : (
          <div className="board-grid">
            {boards.map((board) => (
              <button className="board-card" key={board.id} onClick={() => router.push(`/board/${board.id}`)}>
                <div className="board-preview"><span /><span /><span /></div>
                <strong>{board.title}</strong><small>Otwarta niedawno</small>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
