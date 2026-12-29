import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { logger } from "@/lib/logger";
import { isAuthenticated } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { uploadDir } from "@/lib/uploads";


export async function POST(request: Request) {
  try {
    if (!(await isAuthenticated())) {
      return NextResponse.json({ error: "Du er logget ud — log ind og prøv igen" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Der blev ikke valgt en fil" }, { status: 400 });
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "Filen er ikke et billede — brug PNG, JPG, GIF eller WebP" }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "Billedet er for stort — højst 10 MB" }, { status: 400 });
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
    const url = `/uploads/${filename}?v=${Date.now()}`;
    // In use right away — an upload that also needed "Gem" was easy to lose.
    await prisma.globalSetting.upsert({
      where: { key: "site_map_url" },
      update: { value: url },
      create: { key: "site_map_url", value: url },
    });
    logger.info("upload", "Pladskort uploadet", { filename, bytes: file.size });
    return NextResponse.json({ url });
  } catch (error) {
    logger.error("upload", "Site map upload error", error);
    return NextResponse.json({ error: "Billedet kunne ikke gemmes på serveren — prøv igen" }, { status: 500 });
  }
}
