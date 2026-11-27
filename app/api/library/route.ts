import { connection } from "next/server";
import { listPlaylists } from "@/lib/music";

export async function GET() {
  await connection();
  const playlists = await listPlaylists();
  return Response.json({ playlists });
}
