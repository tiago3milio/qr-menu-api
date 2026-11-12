import { v2 as cloudinary } from "cloudinary";
import { Readable } from "node:stream";

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function assertImageType(mimetype: string) {
  if (!ALLOWED_TYPES.has(mimetype)) {
    throw new Error("UPLOAD_TYPE_INVALID");
  }
}

export function uploadImage(buffer: Buffer, folder: string) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("UPLOAD_NOT_CONFIGURED");
  }

  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret });

  return new Promise<string>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto", fetch_format: "auto" }],
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          reject(new Error("UPLOAD_FAILED"));
          return;
        }
        resolve(result.secure_url);
      },
    );
    Readable.from(buffer).pipe(stream);
  });
}
