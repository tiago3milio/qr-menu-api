import { v2 as cloudinary } from "cloudinary";
import { Readable } from "node:stream";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function assertImageType(mimetype: string) {
  if (!ALLOWED_TYPES.has(mimetype)) {
    throw new Error("UPLOAD_TYPE_INVALID");
  }
}

export function assertImageBytes(buffer: Buffer) {
  const jpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png =
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const gif =
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString("ascii") === "GIF87a" || buffer.subarray(0, 6).toString("ascii") === "GIF89a");
  const webp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";
  if (!jpeg && !png && !gif && !webp) {
    throw new Error("UPLOAD_TYPE_INVALID");
  }
}

function cloudinaryAccount() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });
  return cloudName;
}

function publicIdFromUrl(url: string, cloudName: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== "res.cloudinary.com") return null;
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts[0] !== cloudName || parts[1] !== "image" || parts[2] !== "upload") return null;
  let rest = parts.slice(3);
  if (rest[0]?.includes(",")) rest = rest.slice(1);
  if (rest[0] && /^v\d+$/.test(rest[0])) rest = rest.slice(1);
  const joined = rest.join("/");
  if (!joined.startsWith("qr-menu/")) return null;
  return joined.replace(/\.[a-z0-9]+$/i, "");
}

export async function removeStoredImage(url: string | null | undefined) {
  if (!url) return;
  const cloudName = cloudinaryAccount();
  if (!cloudName) return;
  const publicId = publicIdFromUrl(url, cloudName);
  if (!publicId) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: "image" }).catch(() => undefined);
}

export function uploadImage(buffer: Buffer, folder: string) {
  if (!cloudinaryAccount()) {
    throw new Error("UPLOAD_NOT_CONFIGURED");
  }

  return new Promise<string>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto", fetch_format: "auto" }],
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          reject(new Error("UPLOAD_FAILED", { cause: error?.message ?? "O Cloudinary não devolveu o URL." }));
          return;
        }
        resolve(result.secure_url);
      },
    );
    Readable.from(buffer).pipe(stream);
  });
}
