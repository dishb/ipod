"use client";

import { useEffect, useRef, useState } from "react";
import { LyricsPanel } from "@/components/lyrics-panel";
import type { Playlist, Track } from "@/lib/types";

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const padded = secs.toString().padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${padded}`;
  }
  return `${minutes}:${padded}`;
}

function trackUrl(playlist: string, file: string): string {
  return `/api/audio?playlist=${encodeURIComponent(playlist)}&file=${encodeURIComponent(file)}`;
}

export function Player() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [library, setLibrary] = useState<Playlist[] | null>(null);
  const [playlistName, setPlaylistName] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const playlist = library?.find((item) => item.name === playlistName) ?? null;
  const track: Track | null = playlist?.tracks[index] ?? null;
  const duration =
    mediaDuration != null && Number.isFinite(mediaDuration)
      ? mediaDuration
      : (track?.duration ?? 0);
  const progress =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  useEffect(() => {
    let cancelled = false;
    fetch("/api/library")
      .then((response) => {
        if (!response.ok) throw new Error("library");
        return response.json() as Promise<{ playlists: Playlist[] }>;
      })
      .then((data) => {
        if (cancelled) return;
        setLibrary(data.playlists);
        const first = data.playlists[0];
        const firstTrack = first?.tracks[0];
        if (first && firstTrack && audioRef.current) {
          setPlaylistName(first.name);
          setIndex(0);
          audioRef.current.src = trackUrl(first.name, firstTrack.file);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function load(name: string, file: string, autoplay: boolean) {
    const audio = audioRef.current;
    if (!audio) return;
    setMediaDuration(null);
    setCurrentTime(0);
    audio.src = trackUrl(name, file);
    if (autoplay) {
      void audio.play().catch(() => setPlaying(false));
    }
  }

  function onPlaylistChange(name: string) {
    const nextPlaylist = library?.find((item) => item.name === name);
    setPlaylistName(name);
    setIndex(0);
    const nextTrack = nextPlaylist?.tracks[0];
    if (nextTrack) {
      load(name, nextTrack.file, playing);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    setMediaDuration(null);
    setCurrentTime(0);
  }

  function back() {
    if (!playlist || !track) return;
    if (index === 0) {
      const audio = audioRef.current;
      if (audio) audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const nextIndex = index - 1;
    const nextTrack = playlist.tracks[nextIndex];
    if (!nextTrack) return;
    setIndex(nextIndex);
    load(playlist.name, nextTrack.file, playing);
  }

  function next() {
    if (!playlist || !track) return;
    if (index >= playlist.tracks.length - 1) return;
    const nextIndex = index + 1;
    const nextTrack = playlist.tracks[nextIndex];
    if (!nextTrack) return;
    setIndex(nextIndex);
    load(playlist.name, nextTrack.file, playing);
  }

  function toggle() {
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (!audio.src) {
      load(playlist?.name ?? "", track.file, true);
      return;
    }
    if (audio.paused) {
      void audio.play().catch(() => setPlaying(false));
    } else {
      audio.pause();
    }
  }

  const emptyMessage = failed
    ? "Could not read the music folder."
    : library === null
      ? "Loading…"
      : playlist && playlist.tracks.length === 0
        ? "This playlist has no songs."
        : "No music yet. Add playlist folders of .mp3 files to the music folder next to this project.";

  return (
    <div className="relative min-h-dvh">
      <div className="absolute top-8 left-8">
        <select
          aria-label="Playlist"
          className="border border-[#3a3a3a] text-center appearance-none bg-transparent px-3 py-2 text-sm outline-none disabled:opacity-40 hover:cursor-pointer hover:bg-[#b8b8b8]"
          value={playlistName ?? ""}
          disabled={!library || library.length === 0}
          onChange={(event) => onPlaylistChange(event.target.value)}
        >
          {library && library.length > 0 ? (
            library.map((item) => (
              <option key={item.name} value={item.name}>
                {item.name}
              </option>
            ))
          ) : (
            <option value="">No playlists</option>
          )}
        </select>
      </div>

      <main className="grid min-h-dvh grid-cols-1 items-center gap-10 px-6 py-24 lg:grid-cols-2 lg:gap-16 lg:px-12">
        {track && playlist ? (
          <>
            <section className="w-full max-w-lg justify-self-center text-center">
              <p className="text-sm">{playlist.name}</p>
              <h1 className="mt-10 text-3xl">{track.title}</h1>
              <p className="mt-4 min-h-6">{track.album}</p>
              <p className="mt-1 min-h-6">{track.artist}</p>

              <div className="mt-12 flex items-center gap-3">
                <span className="w-14 text-right text-sm tabular-nums">
                  {formatTime(currentTime)}
                </span>
                <input
                  aria-label="Playback position"
                  className="seek"
                  type="range"
                  min={0}
                  max={duration || 0}
                  step={0.1}
                  value={Math.min(currentTime, duration || 0)}
                  disabled={duration <= 0}
                  onChange={(event) => {
                    const time = Number(event.target.value);
                    if (audioRef.current) audioRef.current.currentTime = time;
                    setCurrentTime(time);
                  }}
                  style={{
                    background: `linear-gradient(to right, #3a3a3a ${progress}%, #c4c4c4 ${progress}%)`,
                  }}
                />
                <span className="w-14 text-left text-sm tabular-nums">
                  {formatTime(duration)}
                </span>
              </div>

              <div className="mt-8 flex items-center justify-center gap-3">
                <button
                  type="button"
                  className="control hover:bg-[#b8b8b8]"
                  onClick={back}
                  disabled={index <= 0}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="control hover:bg-[#b8b8b8]"
                  onClick={toggle}
                >
                  {playing ? "Pause" : "Play"}
                </button>
                <button
                  type="button"
                  className="control hover:bg-[#b8b8b8]"
                  onClick={next}
                  disabled={index >= playlist.tracks.length - 1}
                >
                  Next
                </button>
              </div>
            </section>
            <LyricsPanel
              key={`${playlist.name}/${track.file}`}
              track={track}
              currentTime={currentTime}
            />
          </>
        ) : (
          <p className="max-w-sm justify-self-center text-center text-sm lg:col-span-2">
            {emptyMessage}
          </p>
        )}
      </main>

      <audio
        ref={audioRef}
        preload="metadata"
        className="sr-only"
        onPlay={() => setPlaying(true)}
        onPause={(event) => {
          if (event.currentTarget.readyState === 0) return;
          setPlaying(false);
        }}
        onTimeUpdate={(event) =>
          setCurrentTime(event.currentTarget.currentTime)
        }
        onLoadedMetadata={(event) => {
          const nextDuration = event.currentTarget.duration;
          setMediaDuration(Number.isFinite(nextDuration) ? nextDuration : null);
        }}
        onEnded={() => {
          if (!playlist) return;
          if (index >= playlist.tracks.length - 1) return;
          const nextIndex = index + 1;
          const nextTrack = playlist.tracks[nextIndex];
          if (!nextTrack) return;
          setIndex(nextIndex);
          load(playlist.name, nextTrack.file, true);
        }}
      />
    </div>
  );
}
