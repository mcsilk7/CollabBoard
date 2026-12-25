import type { SVGProps } from "react";
import type { Tool } from "@/types/canvas";

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function BaseIcon({
  size = 18,
  children,
  ...props
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function SelectIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M5 4l6.2 16 2.5-5.6L19.5 12 5 4z" />
    </BaseIcon>
  );
}

export function HandIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M18 11V6a2 2 0 0 0-4 0v4" />
      <path d="M14 10V4a2 2 0 0 0-4 0v6" />
      <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.3L3.3 16.9a2 2 0 0 1 2.8-2.8L8 16" />
    </BaseIcon>
  );
}

export function PenIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 3 21l.5-4.5L17 3z" />
      <path d="M14.5 5.5l4 4" />
    </BaseIcon>
  );
}

export function EraserIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M7 21h13" />
      <path d="M19.5 10.5L13.5 4.5a2.12 2.12 0 0 0-3 0L3.5 11.5a2.12 2.12 0 0 0 0 3L8.5 19.5a2.12 2.12 0 0 0 3 0l8-6a2.12 2.12 0 0 0 0-3z" />
      <path d="M8.5 7.5l8 8" />
    </BaseIcon>
  );
}

export function TextIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M5 6V4h14v2" />
      <path d="M12 4v16" />
      <path d="M9 20h6" />
    </BaseIcon>
  );
}

export function LineIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <line x1="5" y1="19" x2="19" y2="5" />
      <circle cx="5" cy="19" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="19" cy="5" r="1.5" fill="currentColor" stroke="none" />
    </BaseIcon>
  );
}

export function ArrowIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <line x1="5" y1="19" x2="19" y2="5" />
      <polyline points="11 5 19 5 19 13" />
    </BaseIcon>
  );
}

export function RectangleIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4" y="5" width="16" height="14" rx="2.5" />
    </BaseIcon>
  );
}

export function EllipseIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="8" />
    </BaseIcon>
  );
}

export function DiamondIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 3.5L20.5 12 12 20.5 3.5 12 12 3.5z" />
    </BaseIcon>
  );
}

export function TriangleIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 4.5L20.5 19H3.5L12 4.5z" />
    </BaseIcon>
  );
}

export function ToolIcon({ tool, size = 18 }: { tool: Tool; size?: number }) {
  switch (tool) {
    case "select":
      return <SelectIcon size={size} />;
    case "hand":
      return <HandIcon size={size} />;
    case "pen":
      return <PenIcon size={size} />;
    case "eraser":
      return <EraserIcon size={size} />;
    case "text":
      return <TextIcon size={size} />;
    case "line":
      return <LineIcon size={size} />;
    case "arrow":
      return <ArrowIcon size={size} />;
    case "rectangle":
      return <RectangleIcon size={size} />;
    case "ellipse":
      return <EllipseIcon size={size} />;
    case "diamond":
      return <DiamondIcon size={size} />;
    case "triangle":
      return <TriangleIcon size={size} />;
    case "image":
      return <ImageUploadIcon size={size} />;
    case "pdf":
      return <FilePdfIcon size={size} />;
    case "docx":
      return <FileDocxIcon size={size} />;
  }
}

export function BackIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M19 12H5" />
      <polyline points="11 18 5 12 11 6" />
    </BaseIcon>
  );
}

export function UndoIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </BaseIcon>
  );
}

export function RedoIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M15 14l5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </BaseIcon>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </BaseIcon>
  );
}

export function PasteIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M9 4h6a1 1 0 0 1 1 1v2H8V5a1 1 0 0 1 1-1z" />
      <path d="M16 5h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" />
    </BaseIcon>
  );
}

export function DuplicateIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M4 16V6a2 2 0 0 1 2-2h10" />
      <path d="M14 11v6" />
      <path d="M11 14h6" />
    </BaseIcon>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </BaseIcon>
  );
}

export function UnlockIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
    </BaseIcon>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M3 6h18" />
      <path d="M8 6V4a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 4v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </BaseIcon>
  );
}

export function ZoomInIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <line x1="12" y1="6" x2="12" y2="18" />
      <line x1="6" y1="12" x2="18" y2="12" />
    </BaseIcon>
  );
}

export function ZoomOutIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <line x1="6" y1="12" x2="18" y2="12" />
    </BaseIcon>
  );
}

export function SnapIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M6 4v7a6 6 0 0 0 12 0V4" />
      <path d="M6 8h4" />
      <path d="M14 8h4" />
    </BaseIcon>
  );
}

export function RotateResetIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </BaseIcon>
  );
}

export function ImageUploadIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M21 15l-4.5-4.5L7 20" />
    </BaseIcon>
  );
}

export function FilePdfIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <polyline points="14 3 14 9 20 9" />
      <path d="M8 14h8" />
      <path d="M8 17h5" />
    </BaseIcon>
  );
}

export function FileDocxIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
      <polyline points="14 3 14 9 20 9" />
      <path d="M8 13h8" />
      <path d="M8 16h8" />
      <path d="M8 19h5" />
    </BaseIcon>
  );
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M14 4h6v6" />
      <path d="M10 14L20 4" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </BaseIcon>
  );
}
