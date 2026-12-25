export interface PdfPageSpec {
  pageNumber: number;
  width: number;
  height: number;
}

export interface InspectedPdf {
  totalPages: number;
  pages: PdfPageSpec[];
}

const MAX_IMPORTED_PAGES = 50;
const TARGET_PAGE_WIDTH = 520;
const RENDER_SCALE = 2;

type PdfJsModule = typeof import("pdfjs-dist");
type PdfDocumentProxy = Awaited<ReturnType<PdfJsModule["getDocument"]>["promise"]>;

let pdfJsPromise: Promise<PdfJsModule> | null = null;
const docCache = new Map<string, Promise<PdfDocumentProxy>>();
const pageImageCache = new Map<string, Promise<string>>();

async function getPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = import("pdfjs-dist").then((mod) => {
      if (typeof window !== "undefined") {
        mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return mod;
    });
  }
  return pdfJsPromise;
}

/**
 * Inspect a local PDF File before placing it on the canvas to read all pages and exact aspect ratios.
 */
export async function inspectPdfFile(file: File): Promise<InspectedPdf> {
  const pdfjs = await getPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;

  try {
    const totalPages = doc.numPages;
    const count = Math.min(totalPages, MAX_IMPORTED_PAGES);
    const pages: PdfPageSpec[] = [];

    for (let pageNumber = 1; pageNumber <= count; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const ratio = viewport.height / Math.max(viewport.width, 1);
      const width = TARGET_PAGE_WIDTH;
      const height = Math.max(180, Math.round(width * ratio));
      pages.push({ pageNumber, width, height });
    }

    return { totalPages, pages };
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}

async function loadRemotePdfDoc(pdfUrl: string): Promise<PdfDocumentProxy> {
  let cached = docCache.get(pdfUrl);
  if (!cached) {
    cached = (async () => {
      const pdfjs = await getPdfJs();
      const response = await fetch(pdfUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = new Uint8Array(await response.arrayBuffer());
      return pdfjs.getDocument({ data }).promise;
    })();
    docCache.set(pdfUrl, cached);
    cached.catch(() => {
      docCache.delete(pdfUrl);
    });
  }
  return cached;
}

/**
 * Render a single PDF page from an authenticated board file URL into a cached Blob URL.
 */
export function renderPdfPageToUrl(
  pdfUrl: string,
  pageNumber: number
): Promise<string> {
  const cacheKey = `${pdfUrl}#page=${pageNumber}`;
  const existing = pageImageCache.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const doc = await loadRemotePdfDoc(pdfUrl);
    const safePage = Math.max(1, Math.min(pageNumber, doc.numPages));
    const page = await doc.getPage(safePage);
    const viewport = page.getViewport({ scale: RENDER_SCALE });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable");
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png")
    );
    if (!blob) {
      return canvas.toDataURL("image/png");
    }
    return URL.createObjectURL(blob);
  })();

  pageImageCache.set(cacheKey, task);
  task.catch(() => {
    pageImageCache.delete(cacheKey);
  });
  return task;
}
