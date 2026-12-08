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

export function extractSafeUploadFilename(urlOrFilename?: string | null): string | null {
  if (!urlOrFilename) return null;
  const trimmed = urlOrFilename.trim();
  const filename = trimmed.startsWith('/api/v1/uploads/')
    ? trimmed.slice('/api/v1/uploads/'.length)
    : trimmed;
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
