import { v2 as cloudinary } from 'cloudinary';
import { config } from './config.js';

export const cloudinaryEnabled = Boolean(config.cloudinary.cloudName && config.cloudinary.apiKey && config.cloudinary.apiSecret);

if (cloudinaryEnabled) {
  cloudinary.config({
    cloud_name: config.cloudinary.cloudName,
    api_key: config.cloudinary.apiKey,
    api_secret: config.cloudinary.apiSecret,
    secure: true,
  });
}

/**
 * Envia um arquivo (buffer) para o Cloudinary e devolve a URL pública (https, CDN).
 * `folder` organiza por tipo, ex.: "itacare-tcg/produtos", "itacare-tcg/site".
 */
export async function uploadImage(buffer: Buffer, folder: string, publicId?: string): Promise<{ url: string; publicId: string }> {
  if (!cloudinaryEnabled) throw new Error('Cloudinary não configurado (defina CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET).');
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, public_id: publicId, overwrite: true, resource_type: 'image' },
      (err, result) => {
        if (err || !result) return reject(err ?? new Error('Falha no upload para o Cloudinary'));
        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    stream.end(buffer);
  });
}
