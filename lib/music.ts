import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { parseFile } from "music-metadata";
import type { Playlist, Track } from "@/lib/types";

/** Sibling of this project: Documents/ipod/scripts/music when the app lives in Documents/ipod. */
export function musicRoot(): string {
  return path.resolve(process.cwd(), ".", "scripts/music");
}

function isSafeName(name: string): boolean {
  return (
    name.length > 0 &&
    name !== "." &&
    name !== ".." &&
    !name.includes("/") &&
    !name.includes("\\") &&
    !name.includes("\0")
  );
}

export async function resolveTrack(
  playlist: string,
  file: string,
): Promise<string | null> {
  if (!isSafeName(playlist) || !isSafeName(file)) return null;
  if (!file.toLowerCase().endsWith(".mp3")) return null;

  let root: string;
  try {
    root = await realpath(musicRoot());
  } catch {
    return null;
  }

  const candidate = path.resolve(root, playlist, file);
  let realFile: string;
  try {
    const info = await stat(candidate);
    if (!info.isFile()) return null;
    realFile = await realpath(candidate);
  } catch {
    return null;
  }

  if (!realFile.startsWith(root + path.sep)) return null;
  return realFile;
}

function trackFromFile(
  file: string,
  metadata: Awaited<ReturnType<typeof parseFile>> | null,
): Track & { trackNo: number | null } {
  const fallback = path.parse(file).name;
  if (!metadata) {
    return {
      file,
      title: fallback,
      album: "",
      artist: "",
      duration: 0,
      trackNo: null,
    };
  }
  return {
    file,
    title: metadata.common.title || fallback,
    album: metadata.common.album || "",
    artist:
      metadata.common.artist ||
      metadata.common.artists?.filter(Boolean).join(", ") ||
      metadata.common.albumArtist ||
      "",
    duration: metadata.format.duration ?? 0,
    trackNo: metadata.common.trackNumber ?? null,
  };
}

export async function listPlaylists(): Promise<Playlist[]> {
  let rootEntries;
  try {
    rootEntries = await readdir(musicRoot(), { withFileTypes: true });
  } catch {
    return [];
  }

  const folders = rootEntries
    .filter((entry) => entry.isDirectory() && isSafeName(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const playlists: Playlist[] = [];

  for (const folder of folders) {
    const dir = path.join(musicRoot(), folder.name);
    let files;
    try {
      files = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    const mp3s = files.filter(
      (entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".mp3"),
    );

    const tracks = await Promise.all(
      mp3s.map(async (entry) => {
        const metadata = await parseFile(path.join(dir, entry.name), {
          duration: true,
          skipCovers: true,
        }).catch(() => null);
        return trackFromFile(entry.name, metadata);
      }),
    );

    tracks.sort((a, b) => {
      if (a.trackNo != null && b.trackNo != null && a.trackNo !== b.trackNo) {
        return a.trackNo - b.trackNo;
      }
      if (a.trackNo != null && b.trackNo == null) return -1;
      if (a.trackNo == null && b.trackNo != null) return 1;
      return a.file.localeCompare(b.file, undefined, { numeric: true });
    });

    playlists.push({
      name: folder.name,
      tracks: tracks.map(({ trackNo: _trackNo, ...track }) => track),
    });
  }

  return playlists;
}
