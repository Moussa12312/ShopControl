import * as fs from 'fs';
import * as path from 'path';

export const SAFE_UPLOAD_FILENAME_RE = /^[a-z]+_[a-f0-9-]+\.(jpg|png|webp)$/;

/**
 * Retourne les répertoires candidats dans l'ordre de priorité pour le stockage des médias.
 */
export function getUploadDirCandidates(): string[] {
  return [
    path.resolve('/app/apps/api/uploads'),
    path.resolve(process.cwd(), 'uploads'),
    path.resolve(process.cwd(), '../../uploads'),
    path.resolve('/app/uploads'),
  ];
}

export function resolveUploadsDir(): string {
  for (const dir of getUploadDirCandidates()) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  const fallback = path.resolve(process.cwd(), 'uploads');
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

const UPLOAD_URL_PREFIXES = [
  '/api/v1/uploads/kyc/',
  '/api/v1/uploads/messages/',
  '/api/v1/uploads/private/',
  '/api/v1/uploads/',
];

export function isPublicUploadFilename(filename?: string | null): boolean {
  if (!filename || !SAFE_UPLOAD_FILENAME_RE.test(filename)) return false;
  return filename.startsWith('product_') || filename.startsWith('logo_');
}

export function normalizePrivateUploadUrl(urlOrFilename?: string | null): string | null {
  if (!urlOrFilename) return null;
  const filename = extractSafeUploadFilename(urlOrFilename);
  if (!filename) return urlOrFilename;
  if (filename.startsWith('kyc_')) return `/api/v1/uploads/kyc/${filename}`;
  if (filename.startsWith('message_')) return `/api/v1/uploads/messages/${filename}`;
  return `/api/v1/uploads/${filename}`;
}

export function getUploadImageMimeType(filename: string): string {
  const ext = filename.split('.').pop();
  return ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
}

export function extractSafeUploadFilename(urlOrFilename?: string | null): string | null {
  if (!urlOrFilename) return null;
  let filename = urlOrFilename.trim();
  for (const prefix of UPLOAD_URL_PREFIXES) {
    if (filename.startsWith(prefix)) {
      filename = filename.slice(prefix.length);
      break;
    }
  }
  return SAFE_UPLOAD_FILENAME_RE.test(filename) ? filename : null;
}

export function resolveExistingUploadFilePath(urlOrFilename?: string | null): string | null {
  const filename = extractSafeUploadFilename(urlOrFilename);
  if (!filename) return null;
  for (const dir of getUploadDirCandidates()) {
    const candidate = path.resolve(dir, filename);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}
