import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join, resolve, sep } from "path";
import { legacyUploadDir, uploadDir } from "@/lib/uploads";

const CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};


// Serve uploaded files — needed because standalone mode doesn't serve
// files written to public/ after build time
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const ext = path[path.length - 1]?.split(".").pop()?.toLowerCase() ?? "";
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // The persistent upload dir first, then where uploads used to be written.
  for (const baseDir of [uploadDir(), legacyUploadDir()]) {
    const filePath = resolve(join(baseDir, ...path));
    // Never anything outside the uploads directory.
    if (!filePath.startsWith(baseDir + sep)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    try {
      const buffer = await readFile(filePath);
      return new NextResponse(buffer, {
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      /* try the next location */
    }
  }
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
