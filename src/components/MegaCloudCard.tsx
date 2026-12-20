import { useEffect, useState } from 'react';
import { Cloud, ExternalLink, Check, AlertCircle, Link2, Save, X } from 'lucide-react';
import {
  db,
  doc,
  setDoc,
  updateDoc,
  serverTimestamp,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { MEGA_REGISTER_URL, isMegaUrl } from '../lib/media';
import { cn } from '../lib/utils';

interface MegaCloudCardProps {
  compact?: boolean;
  showFolderInput?: boolean;
  className?: string;
}

export function MegaCloudCard({
  compact = false,
  showFolderInput = false,
  className,
}: MegaCloudCardProps) {
  const { user, profile } = useAuth();
  const [folderUrl, setFolderUrl] = useState(profile?.megaFolderUrl || '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setFolderUrl(profile?.megaFolderUrl || '');
  }, [profile?.megaFolderUrl]);

  const savedUrl = profile?.megaFolderUrl && isMegaUrl(profile.megaFolderUrl)
    ? profile.megaFolderUrl
    : '';

  const handleSaveFolder = async () => {
    if (!user) return;
    const trimmed = folderUrl.trim();
    if (trimmed && !isMegaUrl(trimmed)) {
      setStatus({
        type: 'error',
        text: 'Please paste a valid https://mega.nz/... or https://mega.io/... link.',
      });
      return;
    }
    if (trimmed.length > 500) {
      setStatus({ type: 'error', text: 'MEGA link must be 500 characters or fewer.' });
      return;
    }

    setSaving(true);
    setStatus(null);
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        megaFolderUrl: trimmed,
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'publicProfiles', user.uid),
        {
          uid: user.uid,
          displayName: (profile?.displayName || user.displayName || 'Anonymous').slice(0, 100),
          isPublic: true,
          megaFolderUrl: trimmed,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setStatus({
        type: 'success',
        text: trimmed ? 'MEGA folder link saved to your profile.' : 'MEGA folder link cleared.',
      });
    } catch (error) {
      console.error(
        'Firestore Error:',
        JSON.stringify(buildFirestoreErrorInfo(error, OperationType.UPDATE, path))
      );
      setStatus({ type: 'error', text: 'Could not save your MEGA folder link.' });
    } finally {
      setSaving(false);
    }
  };

  if (compact) {
    return (
      <div
        className={cn(
          'rounded-3xl bg-gradient-to-r from-rose-50 via-white to-orange-50 border border-rose-200/70 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
          className
        )}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="p-2.5 rounded-2xl bg-rose-600 text-white shrink-0 shadow-sm">
            <Cloud className="w-5 h-5" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm font-black text-gray-900">
              Recommended: Free 20 GB Encrypted Storage on MEGA Cloud
            </h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              Store large product videos and high-res photos on mega.nz, then paste your share link right into listings or profile posts.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {savedUrl && (
            <a
              href={savedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2.5 bg-white border border-gray-200 text-gray-800 rounded-xl text-xs font-bold hover:bg-gray-50 transition-colors inline-flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5 text-rose-600" />
              My MEGA
            </a>
          )}
          <a
            href={MEGA_REGISTER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors inline-flex items-center gap-1.5 shadow-sm"
          >
            Claim Free 20 GB
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'bg-white p-6 md:p-8 rounded-[40px] shadow-sm border border-rose-100 space-y-5',
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-rose-600 text-white rounded-2xl shadow-md shadow-rose-100 shrink-0">
            <Cloud className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-black tracking-tight text-gray-900">
              MEGA Cloud Storage (20 GB Free)
            </h2>
            <p className="text-sm text-gray-600 leading-relaxed max-w-xl">
              We recommend <span className="font-bold text-gray-900">mega.nz</span> for storing full-size videos and high-resolution photo collections with end-to-end encryption. Register directly on MEGA to claim its free 20 GB tier, then paste share or embed links in your posts and marketplace listings.
            </p>
          </div>
        </div>

        <a
          href={MEGA_REGISTER_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="px-5 py-3 bg-rose-600 text-white rounded-2xl text-xs font-bold hover:bg-rose-700 transition-colors inline-flex items-center justify-center gap-2 shrink-0 shadow-lg shadow-rose-100"
        >
          Claim Free 20 GB on MEGA
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>

      {showFolderInput && user && (
        <div className="pt-4 border-t border-gray-100 space-y-3">
          <label className="text-[11px] font-black uppercase tracking-widest text-gray-400">
            Your Personal MEGA Folder Link (optional)
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={folderUrl}
                onChange={(e) => setFolderUrl(e.target.value)}
                maxLength={500}
                placeholder="https://mega.nz/folder/..."
                className="w-full pl-10 pr-4 py-3 bg-gray-50 rounded-2xl text-sm outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveFolder}
              disabled={saving}
              className="px-5 py-3 bg-gray-900 text-white rounded-2xl text-xs font-bold hover:bg-black transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Link'}
            </button>
            {savedUrl && (
              <a
                href={savedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-2xl text-xs font-bold hover:bg-rose-100 transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                Open Folder
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          {status && (
            <div
              className={cn(
                'px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 border',
                status.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-700'
              )}
            >
              <span className="flex items-center gap-1.5">
                {status.type === 'success' ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                {status.text}
              </span>
              <button type="button" onClick={() => setStatus(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <p className="text-[11px] text-gray-400">
            Note: MEGA does not offer an automatic third-party account creation API, so your free 20 GB account is created directly on mega.nz and linked here manually.
          </p>
        </div>
      )}
    </div>
  );
}
