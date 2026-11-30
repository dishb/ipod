"use client";

import { useEffect, useRef, useState } from "react";
import type { Track } from "@/lib/types";

type LyricLine = {
  text: string;
  time: number | null;
};

type LyricsRecord = {
  instrumental?: unknown;
  plainLyrics?: unknown;
  syncedLyrics?: unknown;
};

type LyricsState =
  | { status: "loading" }
  | { status: "not-found" }
  | { status: "instrumental" }
  | { status: "unavailable" }
  | { status: "error" }
  | { status: "loaded"; lines: LyricLine[] };

function parseSyncedLyrics(lyrics: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const timestampPattern = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lyrics.split(/\r?\n/)) {
    const timestamps = [...rawLine.matchAll(timestampPattern)];
    const text = rawLine.replace(timestampPattern, "").trim();
    if (!text) continue;

    for (const match of timestamps) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = match[3] ? Number(`0.${match[3]}`) : 0;
      lines.push({ text, time: minutes * 60 + seconds + fraction });
    }
  }

  return lines.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
}

function parsePlainLyrics(lyrics: string): LyricLine[] {
  return lyrics
    .split(/\r?\n/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => ({ text, time: null }));
}

export function LyricsPanel({
  track,
  currentTime,
}: {
  track: Track;
  currentTime: number;
}) {
  const [lyrics, setLyrics] = useState<LyricsState>(() =>
    track.title.trim() && track.artist.trim()
      ? { status: "loading" }
      : { status: "unavailable" },
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!track.title.trim() || !track.artist.trim()) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      track_name: track.title,
      artist_name: track.artist,
    });
    if (track.album) params.set("album_name", track.album);
    if (track.duration > 0 && track.duration <= 3600) {
      params.set("duration", String(Math.max(1, Math.round(track.duration))));
    }

    fetch(`https://lrclib.net/api/get?${params}`, {
      headers: { "X-User-Agent": "ipod/0.1.0 (https://github.com/dishb/ipod)" },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 404) {
          setLyrics({ status: "not-found" });
          return;
        }
        if (!response.ok) throw new Error(`LRCLIB returned ${response.status}`);

        const record: unknown = await response.json();
        if (!record || typeof record !== "object") {
          throw new Error("LRCLIB returned an invalid response");
        }
        const result = record as LyricsRecord;
        const syncedLyrics =
          typeof result.syncedLyrics === "string" ? result.syncedLyrics : "";
        const plainLyrics =
          typeof result.plainLyrics === "string" ? result.plainLyrics : "";
        const syncedLines = parseSyncedLyrics(syncedLyrics);
        const lines =
          syncedLines.length > 0
            ? syncedLines
            : parsePlainLyrics(plainLyrics || syncedLyrics);

        if (lines.length > 0) {
          setLyrics({ status: "loaded", lines });
        } else if (result.instrumental === true) {
          setLyrics({ status: "instrumental" });
        } else {
          setLyrics({ status: "not-found" });
        }
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setLyrics({ status: "error" });
      });

    return () => controller.abort();
  }, [track.album, track.artist, track.duration, track.title]);

  const lines = lyrics.status === "loaded" ? lyrics.lines : [];
  const isSynced = lines.some((line) => line.time !== null);
  let activeIndex = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const time = lines[index]?.time;
    if (time == null || time > currentTime) break;
    activeIndex = index;
  }

  useEffect(() => {
    const container = containerRef.current;
    const activeLine = activeLineRef.current;
    if (!container || !activeLine) return;

    const containerBounds = container.getBoundingClientRect();
    const lineBounds = activeLine.getBoundingClientRect();
    const offset =
      lineBounds.top -
      containerBounds.top -
      container.clientHeight * 0.25 +
      lineBounds.height / 2;
    container.scrollTo({
      top: container.scrollTop + offset,
      behavior: "smooth",
    });
  }, [activeIndex, lyrics.status]);

  let message: string | null = null;
  if (lyrics.status === "loading") message = "Finding lyrics…";
  if (lyrics.status === "not-found") message = "Lyrics aren’t available for this track.";
  if (lyrics.status === "instrumental") message = "This track is instrumental.";
  if (lyrics.status === "unavailable") {
    message = "Add artist and title metadata to find lyrics.";
  }
  if (lyrics.status === "error") {
    message = "Lyrics couldn’t be loaded. Check your connection and try another track.";
  }

  return (
    <aside className="w-full max-w-lg justify-self-center lg:sticky lg:top-8">
      <div
        ref={containerRef}
        aria-label="Lyrics"
        className="lyrics-scroll h-[min(55dvh,34rem)] min-h-56 overflow-y-auto text-left"
      >
        {message ? (
          <p className="py-12 text-center text-sm opacity-60">{message}</p>
        ) : (
          <div className="space-y-5 py-[min(13.75dvh,8.5rem)]">
            {lines.map((line, index) => (
              <p
                key={`${line.time ?? "plain"}-${index}`}
                ref={index === activeIndex ? activeLineRef : null}
                aria-current={index === activeIndex ? "true" : undefined}
                className={`text-xl leading-relaxed transition-opacity duration-300 ${
                  !isSynced || index === activeIndex
                    ? "opacity-100"
                    : "opacity-35"
                }`}
              >
                {line.text}
              </p>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
