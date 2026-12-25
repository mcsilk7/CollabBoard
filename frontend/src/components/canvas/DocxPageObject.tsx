"use client";

import { useEffect, useState } from "react";
import { renderDocxFromUrl } from "@/services/docxRenderer";

interface DocxPageObjectProps {
  x: number;
  y: number;
  width: number;
  height: number;
  docxUrl: string;
  fileName: string;
  borderColor: string;
}

export default function DocxPageObject({
  x,
  y,
  width,
  height,
  docxUrl,
  fileName,
  borderColor,
}: DocxPageObjectProps) {
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!docxUrl) return;
    let cancelled = false;
    setFailed(false);

    renderDocxFromUrl(docxUrl)
      .then((res) => {
        if (!cancelled) setHtml(res.html);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [docxUrl]);

  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={8}
        fill="#ffffff"
        stroke={html ? "#d5dced" : borderColor || "#2b7cd3"}
        strokeWidth={1.6}
      />
      <foreignObject
        x={x + 1}
        y={y + 1}
        width={Math.max(40, width - 2)}
        height={Math.max(40, height - 2)}
        style={{ pointerEvents: "none" }}
      >
        <div className="docx-canvas-card">
          <div className="docx-canvas-header">
            <span className="docx-badge">DOCX</span>
            <span className="docx-canvas-filename">{fileName}</span>
          </div>
          {html !== null ? (
            <div
              className="docx-canvas-body"
              dangerouslySetInnerHTML={{
                __html: html || "<p><em>(Pusty dokument)</em></p>",
              }}
            />
          ) : (
            <div className="docx-canvas-loading">
              {failed
                ? "Nie udało się wczytać podglądu — kliknij 2×, aby otworzyć lub pobrać."
                : "Wczytywanie dokumentu DOCX…"}
            </div>
          )}
        </div>
      </foreignObject>
    </g>
  );
}
