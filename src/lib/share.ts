export function profileUrl(uid: string): string {
  return `${window.location.origin}/profile/${encodeURIComponent(uid)}`;
}

export function postUrl(authorId: string, postId: string): string {
  return `${profileUrl(authorId)}?post=${encodeURIComponent(postId)}`;
}

export function listingUrl(productId: string): string {
  return `${window.location.origin}/ecommerce/${encodeURIComponent(productId)}`;
}

export type ShareResult = 'shared' | 'copied';

/** * Use the device share sheet when available (phones), otherwise copy the * link to the clipboard. Returns how it was shared so the UI can confirm. */
export async function shareOrCopy(options: { title: string; text?: string; url: string; }): Promise<ShareResult> {
  const { title, text, url } = options;
  if (typeof navigator !== 'undefined' && 'share' in navigator) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (error) {
      // User cancelled the share sheet — don't fall through to copying.
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'shared';
      }
      // Any other share failure: fall back to copying the link.
    }
  }
  await navigator.clipboard.writeText(url);
  return 'copied';
}