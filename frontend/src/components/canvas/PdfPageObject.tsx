"use client";

import { useEffect, useState } from "react";
import { renderPdfPageToUrl } from "@/services/pdfRenderer";

interface PdfPageObjectProps {
  x: number;
  y: number;
  width: number;
  height: number;
  pdfUrl: string;
  fileName: string;
  pageNumber: number;
  totalPages: number;
  borderColor: string;
}

export default function PdfPageObject({
  x,
  y,
  width,
  height,
  pdfUrl,
  fileName,
  pageNumber,
  totalPages,
  borderColor,
}: PdfPageObjectProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!pdfUrl) return;
    let cancelled = false;
    setFailed(false);

    renderPdfPageToUrl(pdfUrl, pageNumber)
      .then((url) => {
        if (!cancelled) setImageUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [pdfUrl, pageNumber]);

  const shortName =
    fileName.length > 28 ? `${fileName.slice(0, 25)}…` : fileName;
  const pageLabel =
    totalPages > 1 ? `Str. ${pageNumber}/${totalPages}` : "PDF";

  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={6}
        fill="#ffffff"
        stroke={imageUrl ? "#d8dce8" : borderColor || "#e05666"}
        strokeWidth={imageUrl ? 1.5 : 2}
      />

      {imageUrl ? (
        <image
          href={imageUrl}
          x={x}
          y={y}
          width={width}
          height={height}
          preserveAspectRatio="none"
        />
      ) : (
        <g pointerEvents="none">
          <rect
            x={x + 16}
            y={y + 16}
            width={44}
            height={22}
            rx={6}
            fill="#e05666"
          />
          <text
            x={x + 38}
            y={y + 31}
            textAnchor="middle"
            fontSize={11}
            fontWeight={800}
            fill="#ffffff"
          >
            PDF
          </text>
          <text
            x={x + 16}
            y={y + 62}
            fontSize={14}
            fontWeight={700}
            fill="#172033"
          >
            {shortName}
          </text>
          <text
            x={x + 16}
            y={y + 86}
            fontSize={12}
            fontWeight={600}
            fill="#718096"
          >
            {failed
              ? "Nie udało się wyrenderować strony — kliknij 2×, aby otworzyć."
              : `Renderowanie strony ${pageNumber}…`}
          </text>
        </g>
      )}

      {/* Subtle page badge in bottom-right corner */}
      <g pointerEvents="none">
        <rect
          x={x + width - 66}
          y={y + height - 26}
          width={58}
          height={18}
          rx={5}
          fill="rgba(23, 32, 51, 0.72)"
        />
        <text
          x={x + width - 37}
          y={y + height - 13.5}
          textAnchor="middle"
          fontSize={10}
          fontWeight={700}
          fill="#ffffff"
        >
          {pageLabel}
        </text>
      </g>
    </g>
  );
}
