export type Track = {
  file: string;
  title: string;
  album: string;
  artist: string;
  duration: number;
};

export type Playlist = {
  name: string;
  tracks: Track[];
};
