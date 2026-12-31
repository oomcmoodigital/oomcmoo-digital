import { useState, useEffect, useMemo, useRef, type ChangeEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Image as ImageIcon,
  Film,
  FileText,
  Sparkles,
  Plus,
  X,
  ShieldCheck,
  Shield,
  Wallet,
  Copy,
  Check,
  Trash2,
  Upload,
  Link2,
  AlertCircle,
  Download,
  Clock,
  BookOpen,
  Cloud,
  ExternalLink,
} from 'lucide-react';
import {
  db,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { useWallet } from '../contexts/WalletContext';
import {
  sha256ContentHash,
  buildOwnershipStatement,
  shortenAddress,
  networkDisplayName,
  type WalletNetwork,
} from '../lib/wallets';
import {
  compressImageToDataUrl,
  getSafeVideoEmbed,
  isSafeHttpUrl,
  isSafeRasterDataUrl,
  parseMegaUrl,
  MEGA_REGISTER_URL,
} from '../lib/media';
import { reportClientSecurityEvent } from '../services/gemini';
import { format } from 'date-fns';
import { cn } from '../lib/utils';
import { ShareButton } from './ShareButton';
import { postUrl } from '../lib/share';

export type PostType = 'picture' | 'story' | 'text_story' | 'video';

export interface ProfilePost {
  id: string;
  authorId: string;
  authorName: string;
  authorPhotoURL?: string;
  type: PostType;
  visibility: 'public';
  title?: string;
  body?: string;
  mediaUrl?: string;
  theme?: string;
  contentHash: string;
  ownershipStatus: 'hashed_only' | 'wallet_signed';
  ownershipStatement?: string;
  walletAddress?: string;
  walletProvider?: string;
  walletNetwork?: WalletNetwork;
  signature?: string;
  createdAt?: { toDate?: () => Date; toMillis?: () => number };
}

const STORY_THEMES = [
  { id: 'indigo', label: 'Indigo', className: 'bg-gradient-to-br from-indigo-600 to-violet-700 text-white' },
  { id: 'obsidian', label: 'Obsidian', className: 'bg-gradient-to-br from-gray-900 to-slate-800 text-white' },
  { id: 'emerald', label: 'Emerald', className: 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white' },
  { id: 'sunset', label: 'Sunset', className: 'bg-gradient-to-br from-amber-500 to-rose-600 text-white' },
  { id: 'minimal', label: 'Paper', className: 'bg-gradient-to-br from-slate-50 to-indigo-50 text-gray-900 border border-gray-200' },
];

function getThemeClass(themeId?: string): string {
  return STORY_THEMES.find((t) => t.id === themeId)?.className || STORY_THEMES[0].className;
}

function safeTimestampLabel(ts?: { toDate?: () => Date }): string {
  try {
    if (ts?.toDate) {
      return format(ts.toDate(), 'MMM d, yyyy • HH:mm');
    }
  } catch {
    // Ignore formatting failure
  }
  return 'Just now';
}

interface ProfileContentSectionProps {
  profileUid: string;
  profileName: string;
  profilePhotoURL?: string;
  isOwnProfile: boolean;
  currentUserId?: string;
}

export function ProfileContentSection({
  profileUid,
  profileName,
  profilePhotoURL,
  isOwnProfile,
  currentUserId,
}: ProfileContentSectionProps) {
  const { wallet, openWalletModal, signStatement } = useWallet();

  const [posts, setPosts] = useState<ProfilePost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<'all' | 'picture' | 'text_story' | 'video'>('all');

  // Composer state
  const [showComposer, setShowComposer] = useState(false);
  const [postType, setPostType] = useState<PostType>('picture');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [theme, setTheme] = useState('indigo');
  const [signWithWalletOnPost, setSignWithWalletOnPost] = useState(true);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Story viewer, certificate modal, signing/deleting states
  const [activeStory, setActiveStory] = useState<ProfilePost | null>(null);
  const [certificatePost, setCertificatePost] = useState<ProfilePost | null>(null);
  const [signingPostId, setSigningPostId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const sharedPostId = searchParams.get('post');
  const scrolledToSharedPost = useRef<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!profileUid) return;
    setLoadingPosts(true);
    setFeedError(null);

    const q = query(
      collection(db, 'posts'),
      where('authorId', '==', profileUid),
      where('visibility', '==', 'public'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as ProfilePost))
          .sort((a, b) => {
            const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
            const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
            return bTime - aTime;
          });
        setPosts(list);
        setLoadingPosts(false);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'posts');
        console.error('Posts listener error:', JSON.stringify(info));
        setFeedError('Could not load profile posts right now.');
        setLoadingPosts(false);
      }
    );

    return unsubscribe;
  }, [profileUid]);

  const stories = useMemo(() => posts.filter((p) => p.type === 'story'), [posts]);
  const feedPosts = useMemo(() => {
    const nonStories = posts.filter((p) => p.type !== 'story');
    if (activeFilter === 'all') return nonStories;
    return nonStories.filter((p) => p.type === activeFilter);
  }, [posts, activeFilter]);

  // Deep link to a shared post: /profile/<uid>?post=<postId>
  useEffect(() => {
    if (!sharedPostId || loadingPosts || scrolledToSharedPost.current === sharedPostId) return;
    const target = posts.find((post) => post.id === sharedPostId);
    if (!target) return;
    scrolledToSharedPost.current = sharedPostId;
    if (target.type === 'story') {
      setActiveStory(target);
      return;
    }
    setActiveFilter('all');
    // Wait a tick for the feed to render before scrolling to the post.
    setTimeout(() => {
      document
        .getElementById(`post-${sharedPostId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  }, [sharedPostId, loadingPosts, posts]);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2000);
    } catch {
      setFeedError('Could not copy to clipboard automatically.');
    }
  };

  const downloadCertificate = (post: ProfilePost) => {
    const payload = {
      app: 'oOMCMOo Digital',
      postId: post.id,
      authorId: post.authorId,
      authorName: post.authorName,
      contentType: post.type,
      title: post.title || null,
      contentHash: post.contentHash,
      ownershipStatus: post.ownershipStatus,
      walletNetwork: post.walletNetwork || null,
      walletProvider: post.walletProvider || null,
      walletAddress: post.walletAddress || null,
      ownershipStatement: post.ownershipStatement || null,
      signature: post.signature || null,
      createdAt: post.createdAt?.toDate ? post.createdAt.toDate().toISOString() : null,
      note: 'Cryptographic content hash and signature ready to anchor to a Stellar (Soroban), EVM, or Solana registry contract.',
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeFileId = post.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'post';
    a.download = `ownership-proof-${safeFileId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openComposer = (initialType: PostType) => {
    setPostType(initialType);
    setComposerError(null);
    setTitle('');
    setBody('');
    setMediaUrl('');
    setSignWithWalletOnPost(Boolean(wallet));
    setShowComposer(true);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setComposerError('Please select an image file (JPG, PNG, WebP). For videos, paste a hosted MP4/YouTube/Vimeo URL.');
      return;
    }
    setUploadingFile(true);
    setComposerError(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setMediaUrl(compressed);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handlePublish = async () => {
    if (!isOwnProfile || !currentUserId) return;
    setComposerError(null);

    const cleanTitle = title.trim().slice(0, 140);
    const cleanBody = body.trim().slice(0, 4000);
    const cleanMedia = mediaUrl.trim();

    if (postType === 'picture' && !cleanMedia) {
      setComposerError('Add a picture URL or upload a photo.');
      return;
    }
    if (
      (postType === 'picture' || postType === 'story') &&
      cleanMedia &&
      !isSafeRasterDataUrl(cleanMedia) &&
      !isSafeHttpUrl(cleanMedia)
    ) {
      setComposerError('Use an https:// image link or upload a JPG, PNG, or WebP photo.');
      reportClientSecurityEvent('blocked_unsafe_url', `Blocked unsafe ${postType} media URL`);
      return;
    }
    if (postType === 'video') {
      if (!cleanMedia || !getSafeVideoEmbed(cleanMedia)) {
        setComposerError('Enter a valid https:// video URL (YouTube, Vimeo, MEGA file link, or direct MP4/WebM).');
        if (cleanMedia) {
          reportClientSecurityEvent('blocked_unsafe_url', 'Blocked unsafe video URL');
        }
        return;
      }
    }
    if (postType === 'text_story' && !cleanBody) {
      setComposerError('Write your text story before publishing.');
      return;
    }
    if (postType === 'story' && !cleanMedia && !cleanBody) {
      setComposerError('Add a story caption, image URL, or upload a photo.');
      return;
    }
    if (cleanMedia.length > 450000) {
      setComposerError('Media payload exceeds the allowed size limit.');
      reportClientSecurityEvent('oversized_upload_blocked', 'Blocked oversized post media payload');
      return;
    }

    setPublishing(true);
    try {
      const contentHash = await sha256ContentHash({
        authorId: currentUserId,
        type: postType,
        title: cleanTitle,
        body: cleanBody,
        mediaUrl: cleanMedia,
      });

      const payload: Record<string, unknown> = {
        authorId: currentUserId,
        authorName: profileName.slice(0, 100) || 'Anonymous',
        type: postType,
        visibility: 'public',
        contentHash,
        ownershipStatus: 'hashed_only',
        createdAt: serverTimestamp(),
      };

      if (profilePhotoURL && profilePhotoURL.length <= 2000 && /^https?:\/\//i.test(profilePhotoURL)) {
        payload.authorPhotoURL = profilePhotoURL;
      }
      if (cleanTitle) payload.title = cleanTitle;
      if (cleanBody) payload.body = cleanBody;
      if (cleanMedia) payload.mediaUrl = cleanMedia;
      if (postType === 'story' || postType === 'text_story') payload.theme = theme;

      if (wallet && signWithWalletOnPost) {
        const statement = buildOwnershipStatement({
          authorId: currentUserId,
          contentType: postType,
          contentHash,
          walletAddress: wallet.address,
          walletNetwork: wallet.network,
          timestampIso: new Date().toISOString(),
        });
        const signature = await signStatement(statement);
        payload.ownershipStatus = 'wallet_signed';
        payload.ownershipStatement = statement.slice(0, 2000);
        payload.walletAddress = wallet.address.slice(0, 128);
        payload.walletProvider = wallet.providerId.slice(0, 40);
        payload.walletNetwork = wallet.network;
        payload.signature = signature.slice(0, 1024);
      }

      await addDoc(collection(db, 'posts'), payload);
      setShowComposer(false);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.CREATE, 'posts');
      console.error('Publish Post Error:', JSON.stringify(info));
      setComposerError(
        error instanceof Error ? error.message : 'Failed to publish post. Please try again.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleSignExistingPost = async (post: ProfilePost) => {
    if (!isOwnProfile || !currentUserId) return;
    if (!wallet) {
      openWalletModal();
      return;
    }

    setSigningPostId(post.id);
    setFeedError(null);
    try {
      const statement = buildOwnershipStatement({
        authorId: currentUserId,
        contentType: post.type,
        contentHash: post.contentHash,
        walletAddress: wallet.address,
        walletNetwork: wallet.network,
        timestampIso: new Date().toISOString(),
      });
      const signature = await signStatement(statement);
      await updateDoc(doc(db, 'posts', post.id), {
        ownershipStatus: 'wallet_signed',
        ownershipStatement: statement.slice(0, 2000),
        walletAddress: wallet.address.slice(0, 128),
        walletProvider: wallet.providerId.slice(0, 40),
        walletNetwork: wallet.network,
        signature: signature.slice(0, 1024),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error(
        'Sign post error:',
        JSON.stringify(buildFirestoreErrorInfo(error, OperationType.UPDATE, `posts/${post.id}`))
      );
      setFeedError(error instanceof Error ? error.message : 'Could not sign ownership proof.');
    } finally {
      setSigningPostId(null);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!isOwnProfile) return;
    try {
      await deleteDoc(doc(db, 'posts', postId));
      setConfirmDeleteId(null);
      if (activeStory?.id === postId) setActiveStory(null);
    } catch (error) {
      console.error(
        'Delete post error:',
        JSON.stringify(buildFirestoreErrorInfo(error, OperationType.DELETE, `posts/${postId}`))
      );
      setFeedError('Could not delete post.');
    }
  };

  return (
    <section className="space-y-8">
      {/* Header + Quick Post Actions */}
      <div className="bg-white p-6 md:p-8 rounded-[40px] shadow-sm border border-gray-100 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black tracking-tight text-gray-900">
              Stories & Posts
            </h2>
            <p className="text-sm text-gray-500 font-medium">
              Pictures, stories, text stories, and videos with SHA-256 & wallet ownership proofs.
            </p>
          </div>

          {isOwnProfile && (
            <button
              onClick={() => openComposer('picture')}
              className="px-5 py-3 bg-gray-900 text-white rounded-2xl font-bold text-sm hover:bg-black transition-colors flex items-center justify-center gap-2 shrink-0 shadow-lg shadow-gray-200"
            >
              <Plus className="w-4 h-4" />
              New Post
            </button>
          )}
        </div>

        {isOwnProfile && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <QuickActionBtn
              icon={<ImageIcon className="w-4 h-4 text-indigo-600" />}
              label="Picture"
              onClick={() => openComposer('picture')}
            />
            <QuickActionBtn
              icon={<Sparkles className="w-4 h-4 text-pink-600" />}
              label="Story"
              onClick={() => openComposer('story')}
            />
            <QuickActionBtn
              icon={<FileText className="w-4 h-4 text-emerald-600" />}
              label="Text Story"
              onClick={() => openComposer('text_story')}
            />
            <QuickActionBtn
              icon={<Film className="w-4 h-4 text-amber-600" />}
              label="Video"
              onClick={() => openComposer('video')}
            />
          </div>
        )}

        {/* Stories Strip */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-widest text-gray-400">
              Stories ({stories.length})
            </span>
          </div>
          {stories.length === 0 ? (
            <div className="p-5 rounded-3xl bg-gray-50 border border-dashed border-gray-200 text-xs text-gray-500 flex items-center justify-between gap-3">
              <span>No stories yet.</span>
              {isOwnProfile && (
                <button
                  onClick={() => openComposer('story')}
                  className="font-bold text-indigo-600 hover:text-indigo-800"
                >
                  + Add first story
                </button>
              )}
            </div>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2">
              {isOwnProfile && (
                <button
                  onClick={() => openComposer('story')}
                  className="w-28 h-40 shrink-0 rounded-3xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 hover:bg-indigo-50 transition-colors flex flex-col items-center justify-center gap-2 text-indigo-600"
                >
                  <div className="p-2.5 bg-white rounded-2xl shadow-sm">
                    <Plus className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-bold">Add Story</span>
                </button>
              )}
              {stories.map((story) => (
                <button
                  key={story.id}
                  onClick={() => setActiveStory(story)}
                  className={cn(
                    'w-28 h-40 shrink-0 rounded-3xl overflow-hidden relative text-left p-3 flex flex-col justify-between shadow-sm hover:shadow-md transition-shadow group',
                    !story.mediaUrl && getThemeClass(story.theme)
                  )}
                >
                  {story.mediaUrl && !parseMegaUrl(story.mediaUrl) && (
                    <>
                      <img
                        src={story.mediaUrl}
                        alt={story.title || 'Story'}
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/20" />
                    </>
                  )}
                  {story.mediaUrl && parseMegaUrl(story.mediaUrl) && (
                    <div className="absolute inset-0 bg-gradient-to-br from-rose-600 to-orange-500 flex items-center justify-center">
                      <Cloud className="w-8 h-8 text-white/40" />
                    </div>
                  )}
                  <div className="relative z-10 flex justify-end">
                    {story.ownershipStatus === 'wallet_signed' ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-300 drop-shadow" />
                    ) : (
                      <Shield className="w-4 h-4 text-white/70" />
                    )}
                  </div>
                  <div className="relative z-10">
                    <p
                      className={cn(
                        'text-[11px] font-bold line-clamp-3 leading-snug',
                        story.mediaUrl || story.theme !== 'minimal' ? 'text-white' : 'text-gray-900'
                      )}
                    >
                      {story.title || story.body || 'Story'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {feedError && (
        <div className="px-5 py-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{feedError}</span>
          </div>
          <button onClick={() => setFeedError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Feed Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'All Posts' },
            { id: 'picture', label: 'Pictures' },
            { id: 'text_story', label: 'Text Stories' },
            { id: 'video', label: 'Videos' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveFilter(tab.id)}
            className={cn(
              'px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider shrink-0 transition-colors',
              activeFilter === tab.id
                ? 'bg-gray-900 text-white'
                : 'bg-white border border-gray-200 text-gray-500 hover:text-gray-900'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Scrollable Feed */}
      {loadingPosts ? (
        <div className="py-12 flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Loading posts...</p>
        </div>
      ) : feedPosts.length === 0 ? (
        <div className="bg-white rounded-[40px] p-12 border border-gray-100 text-center space-y-3">
          <BookOpen className="w-10 h-10 text-gray-300 mx-auto" />
          <h3 className="text-lg font-bold text-gray-900">No posts in this feed yet</h3>
          <p className="text-sm text-gray-500 max-w-sm mx-auto">
            {isOwnProfile
              ? 'Share a picture, story, text story, or video so visitors can scroll through your work below.'
              : 'This profile has not posted any content yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {feedPosts.map((post) => {
            const videoEmbed = post.type === 'video' ? getSafeVideoEmbed(post.mediaUrl) : null;
            const isSigned = post.ownershipStatus === 'wallet_signed';

            return (
              <article
                key={post.id}
                id={`post-${post.id}`}
                className={cn(
                  'bg-white rounded-[36px] border shadow-sm overflow-hidden scroll-mt-24',
                  sharedPostId === post.id
                    ? 'border-indigo-400 ring-4 ring-indigo-100'
                    : 'border-gray-100'
                )}
              >
                {/* Card Header */}
                <div className="p-6 pb-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-indigo-50 overflow-hidden shrink-0 border border-gray-100 flex items-center justify-center">
                      {post.authorPhotoURL || profilePhotoURL ? (
                        <img
                          src={post.authorPhotoURL || profilePhotoURL}
                          alt={post.authorName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="font-black text-indigo-600 text-sm">
                          {post.authorName.slice(0, 1).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-gray-900 text-sm truncate">{post.authorName}</div>
                      <div className="flex items-center gap-1.5 text-[11px] text-gray-400 font-medium">
                        <Clock className="w-3 h-3" />
                        <span>{safeTimestampLabel(post.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg bg-gray-100 text-gray-600">
                      {post.type === 'text_story' ? 'Text Story' : post.type}
                    </span>

                    {isOwnProfile &&
                      (confirmDeleteId === post.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDeletePost(post.id)}
                            className="px-2.5 py-1 bg-red-600 text-white rounded-lg text-[10px] font-bold"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 bg-gray-100 text-gray-600 rounded-lg text-[10px] font-bold"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(post.id)}
                          aria-label="Delete post"
                          className="p-2 text-gray-300 hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>

                {/* Content Body */}
                {post.type === 'picture' && post.mediaUrl && (
                  (() => {
                    const megaInfo = parseMegaUrl(post.mediaUrl);
                    if (megaInfo) {
                      return (
                        <a
                          href={megaInfo.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mx-6 mb-2 p-8 rounded-3xl bg-gradient-to-br from-rose-50 via-white to-orange-50 border border-rose-100 hover:border-rose-300 transition-colors flex flex-col items-center text-center gap-2"
                        >
                          <div className="p-3 rounded-2xl bg-rose-600 text-white shadow-sm">
                            <Cloud className="w-6 h-6" />
                          </div>
                          <span className="text-sm font-black text-gray-900">Open Picture on MEGA Cloud</span>
                          <span className="text-xs text-gray-500 inline-flex items-center gap-1">
                            View encrypted {megaInfo.kind === 'folder' ? 'folder' : 'file'}
                            <ExternalLink className="w-3.5 h-3.5" />
                          </span>
                        </a>
                      );
                    }
                    return (
                      <div className="bg-gray-100 max-h-[560px] overflow-hidden flex items-center justify-center">
                        <img
                          src={post.mediaUrl}
                          alt={post.title || 'Posted picture'}
                          className="w-full max-h-[560px] object-contain bg-gray-50"
                        />
                      </div>
                    );
                  })()
                )}

                {post.type === 'video' && videoEmbed && (
                  videoEmbed.kind === 'mega_link' ? (
                    <a
                      href={videoEmbed.src}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mx-6 mb-2 p-8 rounded-3xl bg-gradient-to-br from-rose-50 via-white to-orange-50 border border-rose-100 hover:border-rose-300 transition-colors flex flex-col items-center text-center gap-2"
                    >
                      <div className="p-3 rounded-2xl bg-rose-600 text-white shadow-sm">
                        <Cloud className="w-6 h-6" />
                      </div>
                      <span className="text-sm font-black text-gray-900">Open Video on MEGA Cloud</span>
                      <span className="text-xs text-gray-500 inline-flex items-center gap-1">
                        Open encrypted MEGA link
                        <ExternalLink className="w-3.5 h-3.5" />
                      </span>
                    </a>
                  ) : (
                    <div className="bg-black aspect-video w-full">
                      {videoEmbed.kind === 'iframe' ? (
                        <iframe
                          src={videoEmbed.src}
                          title={post.title || 'Video post'}
                          className="w-full h-full"
                          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                          referrerPolicy="no-referrer"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      ) : (
                        <video src={videoEmbed.src} controls className="w-full h-full object-contain" />
                      )}
                    </div>
                  )
                )}

                {post.type === 'text_story' ? (
                  <div className={cn('mx-6 mb-4 p-8 rounded-3xl space-y-3', getThemeClass(post.theme))}>
                    {post.title && <h3 className="text-2xl font-black tracking-tight">{post.title}</h3>}
                    <p className="text-base leading-relaxed whitespace-pre-wrap opacity-95">{post.body}</p>
                  </div>
                ) : (
                  (post.title || post.body) && (
                    <div className="px-6 pt-4 pb-2 space-y-1.5">
                      {post.title && <h3 className="text-lg font-bold text-gray-900">{post.title}</h3>}
                      {post.body && (
                        <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-wrap">{post.body}</p>
                      )}
                    </div>
                  )
                )}

                {/* Ownership Footer */}
                <div className="px-6 py-4 mt-2 border-t border-gray-100 bg-gray-50/50 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    {isSigned ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Signed • {networkDisplayName(post.walletNetwork)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                        <Shield className="w-3.5 h-3.5" />
                        SHA-256 Hashed
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-gray-400 truncate hidden sm:inline">
                      {post.contentHash.slice(0, 22)}...
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isOwnProfile && !isSigned && (
                      <button
                        onClick={() => handleSignExistingPost(post)}
                        disabled={signingPostId === post.id}
                        className="px-3 py-1.5 bg-indigo-600 text-white rounded-xl text-[11px] font-bold hover:bg-indigo-700 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        {signingPostId === post.id
                          ? 'Signing...'
                          : wallet
                            ? 'Sign Proof'
                            : 'Connect to Sign'}
                      </button>
                    )}
                    <ShareButton
                      label="Share post"
                      title={post.title || `Post by ${post.authorName} on oOMCMOo Digital`}
                      text={post.body ? post.body.slice(0, 160) : `See this post by ${post.authorName} on oOMCMOo Digital`}
                      url={postUrl(post.authorId, post.id)}
                      className="px-3 py-1.5 text-[11px]"
                    />
                    {isOwnProfile &&
                      (confirmDeleteId === post.id ? (
                        <>
                          <button
                            onClick={() => handleDeletePost(post.id)}
                            className="px-3 py-1.5 bg-red-600 text-white rounded-xl text-[11px] font-bold"
                          >
                            Confirm delete
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1.5 bg-gray-100 text-gray-600 rounded-xl text-[11px] font-bold"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(post.id)}
                          aria-label="Delete post"
                          className="px-3 py-1.5 bg-red-50 border border-red-100 text-red-600 rounded-xl text-[11px] font-bold hover:bg-red-100 transition-colors flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete post
                        </button>
                      ))}
                    <button
                      onClick={() => setCertificatePost(post)}
                      className="px-3 py-1.5 bg-white border border-gray-200 text-gray-700 rounded-xl text-[11px] font-bold hover:bg-gray-100 transition-colors"
                    >
                      Ownership Proof
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Composer Modal */}
      <AnimatePresence>
        {showComposer && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-end md:items-center justify-center p-0 md:p-6">
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              className="bg-white rounded-t-[40px] md:rounded-[40px] w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
            >
              <div className="p-6 md:p-7 border-b border-gray-100 flex items-center justify-between shrink-0">
                <div>
                  <h2 className="text-xl font-black text-gray-900">Create Content</h2>
                  <p className="text-xs text-gray-500 font-medium">
                    Generates a SHA-256 hash & optional wallet ownership signature
                  </p>
                </div>
                <button
                  onClick={() => setShowComposer(false)}
                  className="p-2.5 bg-gray-50 rounded-2xl text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 md:p-7 space-y-5">
                {/* Type Selector */}
                <div className="grid grid-cols-4 gap-2 p-1 bg-gray-100 rounded-2xl">
                  {(
                    [
                      { id: 'picture', label: 'Picture' },
                      { id: 'story', label: 'Story' },
                      { id: 'text_story', label: 'Text' },
                      { id: 'video', label: 'Video' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPostType(item.id);
                        setComposerError(null);
                      }}
                      className={cn(
                        'py-2.5 rounded-xl text-xs font-bold transition-all',
                        postType === item.id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {composerError && (
                  <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{composerError}</span>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                    Title (optional)
                  </label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={140}
                    placeholder="Give it a title..."
                    className="w-full p-3.5 bg-gray-50 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                  />
                </div>

                {(postType === 'picture' || postType === 'story') && (
                  <div className="space-y-3">
                    <label className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                      {postType === 'story' ? 'Story Image (optional)' : 'Picture'}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <label className="px-4 py-2.5 bg-indigo-50 text-indigo-700 rounded-xl text-xs font-bold hover:bg-indigo-100 cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingFile ? 'Compressing...' : 'Upload Photo'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleFileChange}
                          disabled={uploadingFile}
                        />
                      </label>
                    </div>

                    <div className="relative">
                      <Link2 className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={mediaUrl.startsWith('data:') ? '' : mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        placeholder={
                          mediaUrl.startsWith('data:')
                            ? 'Uploaded image ready (paste URL to replace)'
                            : 'Or paste an image URL (https://...)'
                        }
                        className="w-full pl-10 pr-4 py-3 bg-gray-50 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                      />
                    </div>

                    {mediaUrl && (
                      <div className="relative rounded-2xl overflow-hidden border border-gray-200 max-h-56 bg-gray-50">
                        {parseMegaUrl(mediaUrl) ? (
                          <div className="p-6 text-center space-y-1.5">
                            <Cloud className="w-7 h-7 text-rose-600 mx-auto" />
                            <p className="text-xs font-bold text-gray-800">MEGA Cloud link attached</p>
                            <p className="text-[11px] text-gray-500">Visitors can open your encrypted media link directly.</p>
                          </div>
                        ) : (
                          <img src={mediaUrl} alt="Preview" className="w-full max-h-56 object-contain" />
                        )}
                        <button
                          type="button"
                          onClick={() => setMediaUrl('')}
                          className="absolute top-2 right-2 p-1.5 bg-black/70 text-white rounded-full"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <p className="text-[11px] text-gray-500 flex items-center gap-1.5 flex-wrap">
                      <Cloud className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span>Need extra space for high-res media?</span>
                      <a
                        href={MEGA_REGISTER_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-rose-600 hover:underline inline-flex items-center gap-0.5"
                      >
                        Claim 20 GB free on MEGA
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </p>
                  </div>
                )}

                {postType === 'video' && (
                  <div className="space-y-2">
                    <label className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                      Video URL (YouTube, Vimeo, MEGA file link, or direct MP4/WebM)
                    </label>
                    <input
                      value={mediaUrl}
                      onChange={(e) => setMediaUrl(e.target.value)}
                      placeholder="https://mega.nz/file/... or https://youtube.com/watch?v=..."
                      className="w-full p-3.5 bg-gray-50 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                    />
                    <p className="text-[11px] text-gray-500">
                      Upload big videos to{' '}
                      <a
                        href={MEGA_REGISTER_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-rose-600 hover:underline"
                      >
                        MEGA Cloud (20 GB free)
                      </a>
                      , YouTube, or Vimeo and paste the share link here. MEGA file links embed directly and get hashed with SHA-256.
                    </p>
                  </div>
                )}

                {(postType === 'story' || postType === 'text_story') && (
                  <div className="space-y-2">
                    <label className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                      Card Theme
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {STORY_THEMES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setTheme(t.id)}
                          className={cn(
                            'px-3.5 py-2 rounded-xl text-xs font-bold border transition-all',
                            theme === t.id
                              ? 'border-gray-900 ring-2 ring-gray-900/15'
                              : 'border-gray-200 hover:border-gray-400'
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase tracking-widest text-gray-400">
                    {postType === 'text_story' ? 'Your Story' : 'Caption (optional)'}
                  </label>
                  <textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    maxLength={4000}
                    rows={postType === 'text_story' ? 6 : 3}
                    placeholder={
                      postType === 'text_story'
                        ? 'Write your story here...'
                        : 'Add a caption or note...'
                    }
                    className="w-full p-3.5 bg-gray-50 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm resize-none"
                  />
                </div>

                {/* Wallet Signing Option */}
                <div className="p-4 rounded-2xl border border-indigo-100 bg-indigo-50/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-950">
                      <ShieldCheck className="w-4 h-4 text-indigo-600" />
                      <span>Blockchain Ownership Proof</span>
                    </div>
                    <button
                      type="button"
                      onClick={openWalletModal}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
                    >
                      {wallet ? `${wallet.providerName} (${shortenAddress(wallet.address)})` : 'Connect Wallet'}
                    </button>
                  </div>
                  {wallet ? (
                    <label className="flex items-center gap-2 text-xs text-indigo-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={signWithWalletOnPost}
                        onChange={(e) => setSignWithWalletOnPost(e.target.checked)}
                        className="rounded accent-indigo-600"
                      />
                      Sign this post&apos;s SHA-256 hash with {wallet.providerName} on publish
                    </label>
                  ) : (
                    <p className="text-[11px] text-indigo-800/80">
                      No wallet connected. Your post will still save a real SHA-256 content hash, and you can connect Freighter (Stellar), MetaMask, Phantom, or Trust Wallet to sign it anytime.
                    </p>
                  )}
                </div>
              </div>

              <div className="p-6 border-t border-gray-100 shrink-0">
                <button
                  onClick={handlePublish}
                  disabled={publishing || uploadingFile}
                  className="w-full py-4 bg-gray-900 text-white rounded-2xl font-black text-sm hover:bg-black transition-colors disabled:opacity-50"
                >
                  {publishing
                    ? wallet && signWithWalletOnPost
                      ? 'Waiting for Wallet Signature...'
                      : 'Publishing...'
                    : 'Publish to Profile'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Fullscreen Story Viewer Modal */}
      <AnimatePresence>
        {activeStory && (
          <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[120] flex items-center justify-center p-6">
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              className={cn(
                'relative w-full max-w-md min-h-[480px] max-h-[85vh] rounded-[40px] overflow-hidden shadow-2xl flex flex-col justify-between p-7',
                !activeStory.mediaUrl && getThemeClass(activeStory.theme)
              )}
            >
              {activeStory.mediaUrl && !parseMegaUrl(activeStory.mediaUrl) && (
                <>
                  <img
                    src={activeStory.mediaUrl}
                    alt={activeStory.title || 'Story'}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/40" />
                </>
              )}
              {activeStory.mediaUrl && parseMegaUrl(activeStory.mediaUrl) && (
                <div className="absolute inset-0 bg-gradient-to-br from-rose-700 to-orange-600 flex flex-col items-center justify-center p-6 text-center gap-3">
                  <Cloud className="w-14 h-14 text-white/80" />
                  <a
                    href={parseMegaUrl(activeStory.mediaUrl)!.openUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 bg-white text-rose-700 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shadow-md"
                  >
                    Open Story Media on MEGA
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              <div className="relative z-10 flex items-center justify-between">
                <div className="text-white">
                  <div className="font-bold text-sm">{activeStory.authorName}</div>
                  <div className="text-[11px] opacity-75">{safeTimestampLabel(activeStory.createdAt)}</div>
                </div>
                <button
                  onClick={() => setActiveStory(null)}
                  className="p-2 bg-black/40 text-white rounded-full hover:bg-black/60"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="relative z-10 space-y-4">
                <div className={cn(activeStory.mediaUrl || activeStory.theme !== 'minimal' ? 'text-white' : 'text-gray-900')}>
                  {activeStory.title && <h3 className="text-2xl font-black tracking-tight">{activeStory.title}</h3>}
                  {activeStory.body && (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap mt-1">{activeStory.body}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    onClick={() => {
                      const target = activeStory;
                      setActiveStory(null);
                      setCertificatePost(target);
                    }}
                    className="px-3.5 py-2 bg-white/90 text-gray-900 rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Ownership Proof
                  </button>
                  <ShareButton
                    label="Share story"
                    title={activeStory.title || `Story by ${activeStory.authorName} on oOMCMOo Digital`}
                    text={`See this story by ${activeStory.authorName} on oOMCMOo Digital`}
                    url={postUrl(activeStory.authorId, activeStory.id)}
                  />
                  {isOwnProfile && (
                    <button
                      onClick={() => handleDeletePost(activeStory.id)}
                      className="px-3.5 py-2 bg-red-600/90 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Ownership Certificate Modal */}
      <AnimatePresence>
        {certificatePost && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[130] flex items-end md:items-center justify-center p-0 md:p-6">
            <motion.div
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 30, opacity: 0 }}
              className="bg-white rounded-t-[40px] md:rounded-[40px] w-full max-w-lg max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck
                    className={cn(
                      'w-6 h-6',
                      certificatePost.ownershipStatus === 'wallet_signed'
                        ? 'text-emerald-600'
                        : 'text-amber-500'
                    )}
                  />
                  <div>
                    <h2 className="text-lg font-black text-gray-900">Content Ownership Proof</h2>
                    <p className="text-xs text-gray-500">
                      {certificatePost.ownershipStatus === 'wallet_signed'
                        ? 'Cryptographically signed by author wallet'
                        : 'SHA-256 content hash recorded (not yet wallet-signed)'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setCertificatePost(null)}
                  className="p-2 bg-gray-50 rounded-2xl text-gray-400 hover:text-gray-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
                <CertField
                  label="SHA-256 Content Hash"
                  value={certificatePost.contentHash}
                  copied={copiedKey === 'hash'}
                  onCopy={() => copyText(certificatePost.contentHash, 'hash')}
                />

                {certificatePost.walletAddress && (
                  <CertField
                    label={`Owner Wallet (${networkDisplayName(certificatePost.walletNetwork)})`}
                    value={certificatePost.walletAddress}
                    copied={copiedKey === 'wallet'}
                    onCopy={() => copyText(certificatePost.walletAddress!, 'wallet')}
                  />
                )}

                {certificatePost.signature && (
                  <CertField
                    label="Cryptographic Signature"
                    value={certificatePost.signature}
                    copied={copiedKey === 'sig'}
                    onCopy={() => copyText(certificatePost.signature!, 'sig')}
                  />
                )}

                {certificatePost.ownershipStatement && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                      Signed Statement
                    </div>
                    <pre className="p-3 bg-gray-50 rounded-2xl border border-gray-100 text-[11px] font-mono whitespace-pre-wrap break-all text-gray-700">
                      {certificatePost.ownershipStatement}
                    </pre>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-100 text-indigo-900 leading-relaxed">
                  This proof binds your exact content hash to your wallet signature off-chain with no gas fee. No on-chain smart contract transaction has been broadcast yet — you can download this JSON proof to anchor it in a Stellar Soroban, EVM, or Solana registry contract.
                </div>
              </div>

              <div className="p-6 border-t border-gray-100 flex gap-3">
                <button
                  onClick={() => downloadCertificate(certificatePost)}
                  className="flex-1 py-3.5 bg-gray-900 text-white rounded-2xl text-xs font-bold hover:bg-black transition-colors flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Download Proof JSON
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}

function QuickActionBtn({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="py-3 px-3 bg-gray-50 hover:bg-indigo-50/70 border border-gray-100 hover:border-indigo-200 rounded-2xl text-xs font-bold text-gray-700 transition-all flex items-center justify-center gap-2"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function CertField({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[10px] font-black uppercase tracking-widest text-gray-400">{label}</div>
      <div className="flex items-start gap-2">
        <code className="flex-1 p-3 bg-gray-50 rounded-2xl border border-gray-100 font-mono text-[11px] break-all text-gray-800">
          {value}
        </code>
        <button
          onClick={onCopy}
          className="p-2.5 bg-white border border-gray-200 rounded-xl hover:bg-gray-100 shrink-0"
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-gray-500" />}
        </button>
      </div>
    </div>
  );
}
