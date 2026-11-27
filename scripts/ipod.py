"""
Downloads songs from an exported Spotify playlist (a CSV file) from YouTube by searching for the
song and downloading the most relevant video.

Author: Dishant Bhandula <code.dishb@gmail.com>
"""

from csv import reader
from pathlib import Path
import os

from yt_dlp import YoutubeDL
from mutagen.easyid3 import EasyID3
from dotenv import load_dotenv

load_dotenv()
NODE_PATH = os.getenv("NODE_PATH")
MUSIC_PATH = Path(__file__).parent / "music"
PLAYLISTS_PATH = Path(__file__).parent / "playlists"

# pylint: disable=too-few-public-methods
class Song:
    """
    Represents a song with a title, album, and artist.
    """

    def __init__(self, title: str, album: str, artist: str) -> None:
        self.title = title
        self.album = album
        self.artist = artist

def get_songs_from_playlist(file_name: str) -> list[Song]:
    """
    Extracts song information from a CSV playlist file.

    Args:
        file_name (str): The name of the CSV playlist file.

    Returns:
        list[Song]: A list of Song objects.
    """

    playlist_file_path = PLAYLISTS_PATH / file_name
    songs = []

    with open(playlist_file_path, encoding = "utf-8") as playlist_csv_file:
        playlist_csv_reader = reader(playlist_csv_file)
        next(playlist_csv_reader)

        for row in playlist_csv_reader:
            song = Song(row[2], row[3], row[4])
            songs.append(song)

    return songs

def download_song(song: Song,
                  output_folder: Path,
                  playlist_name: str,
                  node_path: Path,
                  quiet: bool = True
                  ) -> None:
    """
    Downloads a song from YouTube and tags it with metadata.

    Args:
        song (Song): The song to download.
        output_folder (Path): The folder to save the downloaded song.
        playlist_name (str): The name of the playlist the song belongs to.
        node_path (Path): The path to the Node.js executable.
        quiet (bool, optional): Whether to suppress output. Defaults to True.
    """

    output_path = str(output_folder / playlist_name / song.title)

    ydl_opts = {"format": "bestaudio/best",
                "postprocessors": [{"key": "FFmpegExtractAudio",
                                    "preferredcodec": "mp3",
                                    "preferredquality": "320"
                                    },
                                    ],
                "outtmpl": output_path,
                "js_runtimes": {"node": {"path": str(node_path)}},
                "noplaylist": True
                }

    if quiet:
        ydl_opts["quiet"] = True

    with YoutubeDL(ydl_opts) as ydl:
        ydl.download([f"ytsearch1:{song.title} by {song.artist} official audio"])

    audio_file = EasyID3(output_path + ".mp3")
    audio_file["title"] = song.title
    audio_file["artist"] = song.artist
    audio_file["album"] = song.album
    audio_file.save()

if __name__ == "__main__":
    if not NODE_PATH:
        raise ValueError("`NODE_PATH` is not set. Check your `.env` file.")

    if not os.path.exists(MUSIC_PATH):
        os.mkdir(MUSIC_PATH)

    if not os.path.exists(PLAYLISTS_PATH):
        os.mkdir(PLAYLISTS_PATH)

    playlist_file_names = []
    for playlist_file_name in os.listdir(PLAYLISTS_PATH):
        if playlist_file_name.endswith(".csv"):
            if playlist_file_name not in os.listdir(MUSIC_PATH):
                playlist_file_names.append(playlist_file_name)

    for playlist_file_name in playlist_file_names:
        playlist_songs = get_songs_from_playlist(playlist_file_name)
        print(f"[playlist] Downloading {len(playlist_songs)} songs from {playlist_file_name}")

        for playlist_song in playlist_songs:
            print(f"[song] Downloading {playlist_song.title}")
            download_song(playlist_song, MUSIC_PATH, playlist_file_name.split(".")[0], NODE_PATH)
