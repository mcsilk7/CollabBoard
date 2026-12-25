"use client";

import { ExternalLinkIcon, FilePdfIcon } from "@/components/icons/BoardIcons";

interface PdfPreviewModalProps {
  file: { url: string; fileName: string } | null;
  onClose: () => void;
}

export default function PdfPreviewModal({
  file,
  onClose,
}: PdfPreviewModalProps) {
  if (!file) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Podgląd PDF: ${file.fileName}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card pdf-modal">
        <div className="modal-header" style={{ marginBottom: 10 }}>
          <div className="pdf-modal-title">
            <FilePdfIcon size={18} />
            <h2>{file.fileName}</h2>
          </div>
          <div className="pdf-modal-actions">
            <a
              href={file.url}
              target="_blank"
              rel="noopener noreferrer"
              className="pdf-open-link"
              title="Otwórz w nowej karcie"
            >
              <ExternalLinkIcon size={15} />
              <span>Nowa karta</span>
            </a>
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="Zamknij podgląd PDF"
            >
              ✕
            </button>
          </div>
        </div>
        <iframe
          className="pdf-frame"
          src={file.url}
          title={file.fileName}
        />
      </div>
    </div>
  );
}
