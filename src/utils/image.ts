import type { ExtractedLoanData } from '../types/loan';
import { LOAN_FIELDS } from '../types/loan';

export interface PreparedImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
  width: number;
  height: number;
  originalSizeBytes: number;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB strict limit

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
]);

const ALLOWED_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|heic|heif|gif)$/i;

function readFileAsDataUrl(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('We could not open this image. Try a JPEG, PNG, WebP, HEIC, or GIF file.'));
    img.src = src;
  });
}

/**
 * Validates file format (JPEG, PNG, WebP, HEIC, GIF) and 8 MB max size,
 * and compresses large photos in the browser to keep uploads fast and crisp.
 */
export async function prepareImageForUpload(file: File): Promise<PreparedImage> {
  const normalizedMime = (file.type || '').trim().toLowerCase();
  const hasAllowedMime = ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime);
  const hasAllowedExt = ALLOWED_IMAGE_EXTENSIONS.test(file.name || '');

  if (!hasAllowedMime && !hasAllowedExt) {
    throw new Error('Only JPEG, PNG, WebP, HEIC, or GIF images are supported.');
  }

  if (file.size === 0) {
    throw new Error('This file appears to be empty. Please choose another photo.');
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('This image is larger than 8 MB. Please choose a smaller photo under 8 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const rawMime = hasAllowedMime
    ? normalizedMime === 'image/jpg'
      ? 'image/jpeg'
      : normalizedMime
    : /\.png$/i.test(file.name)
      ? 'image/png'
      : /\.webp$/i.test(file.name)
        ? 'image/webp'
        : /\.gif$/i.test(file.name)
          ? 'image/gif'
          : /\.hei[cf]$/i.test(file.name)
            ? 'image/heic'
            : 'image/jpeg';

  // For HEIC/HEIF in browsers that cannot decode them on Canvas, send original data
  let img: HTMLImageElement;
  try {
    img = await loadImageElement(rawDataUrl);
  } catch {
    if (/heic|heif/i.test(rawMime) || /\.hei[cf]$/i.test(file.name)) {
      const base64 = rawDataUrl.split(',')[1] ?? '';
      return {
        dataUrl: rawDataUrl,
        base64,
        mimeType: 'image/heic',
        fileName: file.name || 'loan-document.heic',
        width: 0,
        height: 0,
        originalSizeBytes: file.size,
      };
    }
    throw new Error('This image appears unreadable or corrupted. Please try another photo or screenshot.');
  }

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const needsResize = naturalWidth > MAX_DIMENSION || naturalHeight > MAX_DIMENSION;
  const shouldCompress = needsResize || file.size > 1 * 1024 * 1024;

  if (!shouldCompress && (rawMime === 'image/jpeg' || rawMime === 'image/png' || rawMime === 'image/webp' || rawMime === 'image/gif')) {
    const base64 = rawDataUrl.split(',')[1] ?? '';
    return {
      dataUrl: rawDataUrl,
      base64,
      mimeType: rawMime,
      fileName: file.name || 'loan-document.jpg',
      width: naturalWidth,
      height: naturalHeight,
      originalSizeBytes: file.size,
    };
  }

  const scale = needsResize ? MAX_DIMENSION / Math.max(naturalWidth, naturalHeight) : 1;
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const base64 = rawDataUrl.split(',')[1] ?? '';
    return {
      dataUrl: rawDataUrl,
      base64,
      mimeType: rawMime,
      fileName: file.name || 'loan-document.jpg',
      width: naturalWidth,
      height: naturalHeight,
      originalSizeBytes: file.size,
    };
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const outputMime = rawMime === 'image/png' && !needsResize ? 'image/png' : 'image/jpeg';
  const compressedDataUrl = canvas.toDataURL(outputMime, outputMime === 'image/jpeg' ? JPEG_QUALITY : undefined);
  const base64 = compressedDataUrl.split(',')[1] ?? '';

  return {
    dataUrl: compressedDataUrl,
    base64,
    mimeType: outputMime,
    fileName: file.name || 'loan-document.jpg',
    width: targetWidth,
    height: targetHeight,
    originalSizeBytes: file.size,
  };
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCurrencyValue(value: number | null | undefined, symbol?: string | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const prefix = symbol && symbol.trim() ? symbol.trim() : '₹';
  const useIndianLocale = prefix === '₹' || /inr|rs/i.test(prefix);
  const formatted = new Intl.NumberFormat(useIndianLocale ? 'en-IN' : 'en-US', {
    minimumFractionDigits: Math.abs(value % 1) > 0.004 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(value);
  return `${prefix}${formatted}`;
}

export function formatPercentValue(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(2)}%`;
}

export function formatFieldValue(key: keyof ExtractedLoanData, value: ExtractedLoanData[keyof ExtractedLoanData]): string | null {
  if (value === null || value === undefined) return null;
  if (key === 'tenure_months') {
    const num = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(num)) {
      return `${num} ${num === 1 ? 'month' : 'months'}`;
    }
    return String(value);
  }
  if (key === 'interest_type') {
    if (value === 'flat') return 'Flat';
    if (value === 'reducing') return 'Reducing balance';
    return null;
  }
  const str = String(value).trim();
  return str.length > 0 ? str : null;
}

export function buildCsvContent(data: ExtractedLoanData): string {
  const escape = (cell: string) => `"${cell.replace(/"/g, '""')}"`;
  const rows = [
    ['Field', 'JSON Key', 'Extracted Value'].map(escape).join(','),
    ...LOAN_FIELDS.map((field) => {
      const raw = data[field.key];
      const formatted = raw === null || raw === undefined ? 'null' : String(raw);
      return [field.label, field.key, formatted].map(escape).join(',');
    }),
  ];
  return rows.join('\n');
}

export function downloadTextFile(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
