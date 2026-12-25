export interface RenderedDocx {
  html: string;
  plainText: string;
}

const docxCache = new Map<string, Promise<RenderedDocx>>();

function sanitizeHtml(rawHtml: string): string {
  if (typeof window === "undefined") return "";
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, "text/html");

  const forbidden = doc.querySelectorAll("script, style, iframe, object, embed, form, link, meta");
  forbidden.forEach((el) => el.remove());

  const all = doc.body.querySelectorAll("*");
  all.forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
      } else if ((name === "href" || name === "src") && val.startsWith("javascript:")) {
        el.removeAttribute(attr.name);
      }
    }
  });

  return doc.body.innerHTML;
}

async function convertArrayBufferToDocx(arrayBuffer: ArrayBuffer): Promise<RenderedDocx> {
  const mammoth = await import("mammoth");
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const html = sanitizeHtml(result.value || "");
  const plainText = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return { html, plainText };
}

export async function inspectDocxFile(
  file: File
): Promise<{ width: number; height: number }> {
  try {
    const buffer = await file.arrayBuffer();
    const { plainText } = await convertArrayBufferToDocx(buffer);
    const width = 540;
    // Estimate readable document height based on text length (clamped nicely)
    const estimatedLines = Math.ceil(Math.max(plainText.length, 120) / 58);
    const height = Math.max(360, Math.min(820, 110 + estimatedLines * 22));
    return { width, height };
  } catch {
    return { width: 540, height: 520 };
  }
}

export function renderDocxFromUrl(docxUrl: string): Promise<RenderedDocx> {
  const existing = docxCache.get(docxUrl);
  if (existing) return existing;

  const task = (async () => {
    const res = await fetch(docxUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = await res.arrayBuffer();
    return convertArrayBufferToDocx(buffer);
  })();

  docxCache.set(docxUrl, task);
  task.catch(() => {
    docxCache.delete(docxUrl);
  });
  return task;
}
