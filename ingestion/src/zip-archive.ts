import yauzl from "yauzl";

export const MAX_ZIP_ENTRIES = 50;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;

export type ZipEntryFile = {
  path: string;
  filename: string;
  buffer: Buffer;
};

export function isZipBuffer(buffer: Buffer) {
  return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) && (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08);
}

export function isOfficePackage(filename: string) {
  return /\.(docx|xlsx|pptx|odt|ods|odp)$/i.test(filename);
}

export function isZipDownload(buffer: Buffer, filename: string, mimeType: string, sourceUrl: string) {
  if (isOfficePackage(filename) || isOfficePackage(sourceUrl)) return false;
  const mime = mimeType.toLowerCase();
  if (mime.includes("application/zip") || mime.includes("application/x-zip-compressed")) return true;
  if (/\.zip(\?|#|$)/i.test(filename) || /\.zip(\?|#|$)/i.test(sourceUrl)) return true;
  return isZipBuffer(buffer);
}

export function safeZipEntryPath(name: string) {
  const normalized = name.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.endsWith("/")) return null;
  const parts = normalized.split("/").filter(Boolean);
  if (parts.some((part) => part === ".." || part === ".")) return null;
  if (parts.some((part) => part === "__MACOSX" || part === ".DS_Store")) return null;
  if (normalized.startsWith("__MACOSX/") || normalized.endsWith("/.DS_Store")) return null;
  return parts.join("/");
}

export function childSourceUrl(zipUrl: string, entryPath: string) {
  return `${zipUrl}#${entryPath}`;
}

function readStream(stream: NodeJS.ReadableStream, limit: number) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    stream.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        stream.resume();
        reject(new Error("O arquivo ZIP excede o limite de extração."));
        return;
      }
      chunks.push(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

export async function unpackZip(buffer: Buffer): Promise<ZipEntryFile[]> {
  const zip = await yauzl.fromBufferPromise(buffer, { lazyEntries: true, validateEntrySizes: true, decodeStrings: false });
  const files: ZipEntryFile[] = [];
  let total = 0;
  let counted = 0;
  await new Promise<void>((resolve, reject) => {
    zip.readEntry();
    zip.on("entry", (entry) => {
      void (async () => {
        try {
          const rawName = Buffer.isBuffer(entry.fileName) ? entry.fileName.toString("utf8") : String(entry.fileName);
          const entryPath = safeZipEntryPath(rawName);
          if (!entryPath) {
            zip.readEntry();
            return;
          }
          counted += 1;
          if (counted > MAX_ZIP_ENTRIES) throw new Error("O arquivo ZIP tem demasiados ficheiros.");
          if (entry.uncompressedSize > MAX_ZIP_UNCOMPRESSED_BYTES || total + entry.uncompressedSize > MAX_ZIP_UNCOMPRESSED_BYTES) {
            throw new Error("O arquivo ZIP excede o limite de extração.");
          }
          const stream = await zip.openReadStreamPromise(entry);
          const file = await readStream(stream, MAX_ZIP_UNCOMPRESSED_BYTES - total);
          total += file.length;
          files.push({
            path: entryPath,
            filename: entryPath.split("/").pop() || entryPath,
            buffer: file,
          });
          zip.readEntry();
        } catch (error) {
          reject(error);
        }
      })();
    });
    zip.on("end", () => resolve());
    zip.on("error", reject);
  });
  zip.close();
  return files;
}

export function stripXml(xml: string) {
  return xml
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export async function extractDocxText(buffer: Buffer) {
  const entries = await unpackZip(buffer);
  const document = entries.find((entry) => entry.path === "word/document.xml");
  if (!document) return "";
  return stripXml(document.buffer.toString("utf8"));
}

export function zipEntryFromHtml(html: string, baseUrl: string) {
  const matches = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1] ?? "");
  const found = matches.find((href) => /\.zip(\?|$)/i.test(href) || /downloadProcedurePiece|donwloadProcedurePiece|procedure\/download/i.test(href));
  if (!found) return null;
  try {
    return new URL(found, baseUrl).toString();
  } catch {
    return null;
  }
}
