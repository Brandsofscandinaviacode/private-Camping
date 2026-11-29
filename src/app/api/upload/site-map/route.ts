import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { logger } from "@/lib/logger";
import { requireAuth } from "@/lib/auth";
import { uploadDir } from "@/lib/uploads";


export async function POST(request: Request) {
  try {
    await requireAuth();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "Only images allowed" }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "File too large (max 10MB)" }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const ext = file.name.split(".").pop()?.toLowerCase() || "png";
    // SVG is excluded: it can carry script and is served from our origin.
    if (!["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) {
      return NextResponse.json({ error: "Kun PNG, JPG, GIF eller WebP" }, { status: 400 });
    }
    const filename = `site-map.${ext}`;
    const dir = uploadDir();

    // Ensure directory exists
    await mkdir(dir, { recursive: true });

    const filePath = join(dir, filename);
    await writeFile(filePath, buffer);

    // Versioned URL: the file name stays the same, so a replaced map would
    // otherwise be served from the browser cache for up to an hour.
    return NextResponse.json({ url: `/uploads/${filename}?v=${Date.now()}` });
  } catch (error) {
    logger.error("upload", "Site map upload error", error);
    return NextResponse.json({ error: `Upload failed: ${error instanceof Error ? error.message : "Unknown error"}` }, { status: 500 });
  }
}
