import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { connection } from "next/server";
import { resolveTrack } from "@/lib/music";

function parseRange(
  header: string,
  size: number,
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;

  const startStr = match[1] ?? "";
  const endStr = match[2] ?? "";
  if (startStr === "" && endStr === "") return null;

  if (startStr === "") {
    const suffix = Number(endStr);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(startStr);
  const end = endStr === "" ? size - 1 : Number(endStr);
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= size ||
    end < start
  ) {
    return null;
  }

  return { start, end: Math.min(end, size - 1) };
}

function streamResponse(
  filePath: string,
  start: number,
  end: number,
  size: number,
  status: 200 | 206,
) {
  const nodeStream = createReadStream(filePath, { start, end });
  const body = Readable.toWeb(nodeStream) as ReadableStream;
  const headers = new Headers({
    "Content-Type": "audio/mpeg",
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Cache-Control": "no-store",
  });
  if (status === 206) {
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  }
  return new Response(body, { status, headers });
}

export async function GET(request: Request) {
  await connection();

  const url = new URL(request.url);
  const playlist = url.searchParams.get("playlist");
  const file = url.searchParams.get("file");
  if (!playlist || !file) {
    return Response.json(
      { error: "Missing playlist or file." },
      { status: 400 },
    );
  }

  const filePath = await resolveTrack(playlist, file);
  if (!filePath) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  let size: number;
  try {
    const info = await stat(filePath);
    size = info.size;
  } catch {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  if (size === 0) {
    return new Response(null, { status: 204 });
  }

  const range = request.headers.get("range");
  if (!range) {
    return streamResponse(filePath, 0, size - 1, size, 200);
  }

  const parsed = parseRange(range, size);
  if (!parsed) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${size}` },
    });
  }

  return streamResponse(filePath, parsed.start, parsed.end, size, 206);
}
