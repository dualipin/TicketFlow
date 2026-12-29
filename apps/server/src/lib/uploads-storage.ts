import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveUploadsDir } from "@ticketflow/db";

export type UploadNamespace = "tickets" | "productos";

export interface SaveUploadParams {
  namespace: UploadNamespace;
  prefix: string;
  extension: string;
  file: File;
}

export interface StoredUploadFile {
  relativeUrl: string;
  filename: string;
  absolutePath: string;
}

export interface UploadsStorage {
  readonly rootDir: string;
  save(params: SaveUploadParams): Promise<StoredUploadFile>;
  removeByUrl(relativeUrl: string): Promise<void>;
  serve(rawRelativePath: string, rangeHeader?: string): Promise<Response>;
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  webm: "video/webm",
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  aac: "audio/aac",
};

function guessMimeType(pathStr: string): string {
  const ext = pathStr.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

function isInsideRoot(rootDir: string, targetPath: string): boolean {
  return targetPath !== rootDir && targetPath.startsWith(rootDir + path.sep);
}

/**
 * Crea un módulo de almacenamiento local de archivos subidos (`/uploads/*`),
 * unificando guardado, borrado seguro, protección anti path-traversal y servicio HTTP con Range.
 */
export function createLocalUploadsStorage(rootDir?: string): UploadsStorage {
  const resolvedRoot = path.resolve(
    rootDir ?? resolveUploadsDir(process.env.UPLOADS_DIR)
  );

  return {
    rootDir: resolvedRoot,

    async save({ namespace, prefix, extension, file }: SaveUploadParams): Promise<StoredUploadFile> {
      const cleanExt = extension.replace(/^\.+/, "").toLowerCase() || "bin";
      const targetDir = path.join(resolvedRoot, namespace);
      await mkdir(targetDir, { recursive: true });

      const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      const filename = `${prefix}_${uniqueSuffix}.${cleanExt}`;
      const absolutePath = path.join(targetDir, filename);

      const arrayBuffer = await file.arrayBuffer();
      await writeFile(absolutePath, Buffer.from(arrayBuffer));

      return {
        relativeUrl: `/uploads/${namespace}/${filename}`,
        filename,
        absolutePath,
      };
    },

    async removeByUrl(relativeUrl: string): Promise<void> {
      if (!relativeUrl) return;
      const normalizedRel = relativeUrl.replace(/^\/?uploads\/?/, "");
      if (!normalizedRel) return;

      const filePath = path.resolve(resolvedRoot, normalizedRel);
      if (!isInsideRoot(resolvedRoot, filePath)) {
        return;
      }

      await unlink(filePath).catch(() => undefined);
    },

    async serve(rawRelativePath: string, rangeHeader?: string): Promise<Response> {
      let decodedRelative: string;
      try {
        decodedRelative = decodeURIComponent(rawRelativePath);
      } catch {
        return new Response("Ruta inválida", { status: 400 });
      }

      const filePath = path.resolve(resolvedRoot, decodedRelative);
      if (!isInsideRoot(resolvedRoot, filePath)) {
        return new Response("Acceso denegado", { status: 403 });
      }

      const info = await stat(filePath).catch(() => null);
      if (!info || !info.isFile()) {
        return new Response("Archivo no encontrado", { status: 404 });
      }

      const totalSize = info.size;
      const contentType = guessMimeType(filePath);

      if (typeof Bun !== "undefined") {
        const file = Bun.file(filePath);
        if (rangeHeader && totalSize > 0) {
          const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
          if (match) {
            const start = match[1] ? parseInt(match[1], 10) : 0;
            const end = match[2] ? parseInt(match[2], 10) : totalSize - 1;
            const clampedStart = Math.max(0, Math.min(start, totalSize - 1));
            const clampedEnd = Math.max(clampedStart, Math.min(end, totalSize - 1));
            const chunkLength = clampedEnd - clampedStart + 1;

            return new Response(file.slice(clampedStart, clampedEnd + 1), {
              status: 206,
              headers: {
                "Content-Range": `bytes ${clampedStart}-${clampedEnd}/${totalSize}`,
                "Accept-Ranges": "bytes",
                "Content-Length": String(chunkLength),
                "Content-Type": contentType,
              },
            });
          }
        }

        return new Response(file, {
          status: 200,
          headers: {
            "Accept-Ranges": "bytes",
            "Content-Length": String(totalSize),
            "Content-Type": contentType,
          },
        });
      }

      const buffer = await readFile(filePath);
      return new Response(buffer, {
        status: 200,
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Length": String(totalSize),
          "Content-Type": contentType,
        },
      });
    },
  };
}
