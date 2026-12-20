export const MEGA_REGISTER_URL = 'https://mega.nz/register';
export const MEGA_HOME_URL = 'https://mega.nz/';

const MEGA_HOSTS = new Set(['mega.nz', 'www.mega.nz', 'mega.io', 'www.mega.io']);

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getSafeExternalHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeRasterDataUrl(url?: string): boolean {
  if (!url) return false;
  return /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url.trim());
}

export function isMegaUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' && MEGA_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Normalizes a MEGA share link so video/file embeds use mega.nz/embed/<id>#<key>.
 * Folders cannot be embedded in iframes and should be opened in a new tab.
 */
export function parseMegaUrl(url?: string): {
  kind: 'file' | 'folder' | 'other';
  openUrl: string;
  embedUrl?: string;
} | null {
  if (!isMegaUrl(url)) return null;
  const parsed = new URL(url!.trim());
  const normalized = parsed.toString();

  // Matches /file/<id>#<key> or /embed/<id>#<key>
  const fileMatch = parsed.pathname.match(/^\/(?:file|embed)\/([a-zA-Z0-9_-]+)\/?$/);
  if (fileMatch) {
    const id = fileMatch[1];
    const hash = parsed.hash && /^#[a-zA-Z0-9_-]+$/.test(parsed.hash) ? parsed.hash : '';
    return {
      kind: 'file',
      openUrl: `https://mega.nz/file/${id}${hash}`,
      embedUrl: `https://mega.nz/embed/${id}${hash}`,
    };
  }

  if (parsed.pathname.startsWith('/folder/')) {
    return {
      kind: 'folder',
      openUrl: normalized,
    };
  }

  return {
    kind: 'other',
    openUrl: normalized,
  };
}

export function getSafeVideoEmbed(
  url?: string
): { kind: 'iframe' | 'video' | 'mega_link'; src: string } | null {
  if (!url) return null;
  const trimmed = url.trim();
  const safeHref = getSafeExternalHref(trimmed);
  if (!safeHref) return null;

  const ytMatch = safeHref.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch?.[1]) {
    return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}` };
  }

  const vimeoMatch = safeHref.match(/vimeo\.com\/(?:video\/)?(\d{6,12})/);
  if (vimeoMatch?.[1]) {
    return { kind: 'iframe', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  }

  const mega = parseMegaUrl(safeHref);
  if (mega) {
    if (mega.embedUrl) {
      return { kind: 'iframe', src: mega.embedUrl };
    }
    return { kind: 'mega_link', src: mega.openUrl };
  }

  return { kind: 'video', src: safeHref };
}

export function compressImageToDataUrl(
  file: File,
  maxDim = 1080,
  maxChars = 340000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new window.Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas context unavailable.'));
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.82;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > maxChars && quality > 0.35) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > maxChars) {
          return reject(
            new Error(
              'Image is still too large after compression. Please pick a smaller photo or paste an image / MEGA link.'
            )
          );
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function compressImageUrlIfDataUrl(
  rawUrl: string,
  maxDim = 1080,
  maxChars = 340000
): Promise<string> {
  if (!rawUrl.startsWith('data:') || (isSafeRasterDataUrl(rawUrl) && rawUrl.length <= maxChars)) {
    return rawUrl;
  }
  const res = await fetch(rawUrl);
  const blob = await res.blob();
  const file = new File([blob], 'image.png', { type: blob.type || 'image/png' });
  return compressImageToDataUrl(file, maxDim, maxChars);
}
