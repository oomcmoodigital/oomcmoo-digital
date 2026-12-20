import { auth } from '../lib/firebase';

async function getAuthHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google to use AI features.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function generateChatResponse(
  messages: { role: string; content: string }[],
  _systemInstruction?: string
): Promise<string | undefined> {
  const headers = await getAuthHeaders();
  const capped = messages
    .slice(-15)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      content: String(m.content || '').slice(0, 2000),
    }))
    .filter((m) => m.content.trim().length > 0);

  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify({ messages: capped }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({ error: 'AI request failed.' }));
    throw new Error(err.error || 'AI request failed.');
  }

  const data = (await response.json()) as { text?: string };
  return data.text;
}

export async function reportClientSecurityEvent(
  type:
    | 'blocked_unsafe_url'
    | 'invalid_invite_attempt'
    | 'wallet_signature_rejected'
    | 'oversized_upload_blocked'
    | 'prohibited_listing_blocked'
    | 'listing_reported',
  detail: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const token = await user.getIdToken();
    await fetch('/api/security/client-event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ type, detail: detail.slice(0, 240) }),
    });
  } catch {
    // Non-blocking audit report
  }
}
