"use client";

import { useEffect, useState } from "react";
import { renderDocxFromUrl } from "@/services/docxRenderer";
import { ExternalLinkIcon, FileDocxIcon } from "@/components/icons/BoardIcons";

interface DocxPreviewModalProps {
  file: { url: string; fileName: string } | null;
  onClose: () => void;
}

export default function DocxPreviewModal({
  file,
  onClose,
}: DocxPreviewModalProps) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setHtml(null);
    setError(false);

    renderDocxFromUrl(file.url)
      .then((res) => {
        if (!cancelled) setHtml(res.html);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  if (!file) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Podgląd DOCX: ${file.fileName}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card pdf-modal">
        <div className="modal-header" style={{ marginBottom: 10 }}>
          <div className="pdf-modal-title">
            <FileDocxIcon size={18} />
            <h2>{file.fileName}</h2>
          </div>
          <div className="pdf-modal-actions">
            <a
              href={file.url}
              download={file.fileName}
              className="pdf-open-link"
              title="Pobierz plik DOCX"
            >
              <ExternalLinkIcon size={15} />
              <span>Pobierz DOCX</span>
            </a>
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="Zamknij podgląd DOCX"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="docx-modal-body">
          {error ? (
            <p className="modal-error">
              Nie udało się wyrenderować dokumentu. Możesz go pobrać przyciskiem powyżej.
            </p>
          ) : html === null ? (
            <p className="modal-muted">Wczytywanie dokumentu…</p>
          ) : (
            <div
              className="docx-rendered-content"
              dangerouslySetInnerHTML={{
                __html: html || "<p><em>(Pusty dokument)</em></p>",
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
