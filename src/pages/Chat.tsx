import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  db,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  addDoc,
  serverTimestamp,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  arrayUnion,
  writeBatch,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import {
  Send,
  Sparkles,
  User as UserIcon,
  ArrowLeft,
  MessageSquare,
  Users,
  Plus,
  X,
  CheckCircle2,
  AlertCircle,
  LogIn,
  Link2,
  Globe,
  Lock,
  KeyRound,
  Copy,
  Check,
  Trash2,
  Compass,
} from 'lucide-react';
import { generateChatResponse, reportClientSecurityEvent } from '../services/gemini';
import { format } from 'date-fns';
import { cn } from '../lib/utils';

interface Message {
  id: string;
  senderId: string;
  senderName?: string;
  isAi?: boolean;
  text: string;
  createdAt: any;
}

interface Conversation {
  id: string;
  participants: string[];
  type: 'ecommerce' | 'group';
  accessMode?: 'open' | 'invite';
  lastMessage: string;
  updatedAt?: any;
  name?: string;
  description?: string;
  isGroup?: boolean;
  createdBy?: string;
}

interface GroupInvite {
  id: string;
  convId: string;
  groupName: string;
  createdBy: string;
  mode: 'one-time' | 'permanent';
  active: boolean;
  usedCount: number;
  usedBy?: string;
  createdAt?: any;
}

interface UserSummary {
  uid: string;
  displayName: string;
  photoURL: string;
}

type EntranceSelection = 'open' | 'permanent' | 'one-time';

function generateInviteToken(length = 24): string {
  // 64-character URL-safe alphabet eliminates modulo bias with crypto.getRandomValues bytes
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b & 63]).join('');
}

export default function Chat() {
  const { convId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const inviteParam = searchParams.get('invite');

  const { user, profile, loading: authLoading, signIn } = useAuth();
  const [sidebarTab, setSidebarTab] = useState<'my-chats' | 'discover'>('my-chats');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [openGroups, setOpenGroups] = useState<Conversation[]>([]);
  const [previewGroup, setPreviewGroup] = useState<Conversation | null>(null);
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'loading' | 'open' | 'denied'>('idle');

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  // Pending invite state (from ?invite=...)
  const [pendingInvite, setPendingInvite] = useState<GroupInvite | null>(null);
  const [inviteStatus, setInviteStatus] = useState<'idle' | 'loading' | 'valid' | 'invalid' | 'used'>('idle');
  const [joiningGroup, setJoiningGroup] = useState(false);

  // Create group modal state
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [availableUsers, setAvailableUsers] = useState<UserSummary[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [entranceMode, setEntranceMode] = useState<EntranceSelection>('open');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Manage invites modal state
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [groupInvites, setGroupInvites] = useState<GroupInvite[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  if (fatalError) {
    throw fatalError;
  }

  // Listen to user's conversations
  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setConversations([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setChatError(null);

    const path = 'conversations';
    const q = query(
      collection(db, path),
      where('participants', 'array-contains', user.uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as Conversation))
          .sort((a, b) => {
            const aTime = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
            const bTime = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
            return bTime - aTime;
          });
        setConversations(list);
        setLoading(false);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
        console.error('Firestore Error:', JSON.stringify(info));
        setLoading(false);
        if (info.error.toLowerCase().includes('permission')) {
          setFatalError(new Error(JSON.stringify(info)));
        } else {
          setChatError('Could not load conversations. Please try again.');
        }
      }
    );

    return unsubscribe;
  }, [authLoading, user]);

  // Listen to public free-entrance open groups
  useEffect(() => {
    if (authLoading || !user) {
      setOpenGroups([]);
      return;
    }

    const path = 'conversations';
    const q = query(
      collection(db, path),
      where('accessMode', '==', 'open'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as Conversation))
          .sort((a, b) => {
            const aTime = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
            const bTime = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
            return bTime - aTime;
          });
        setOpenGroups(list);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
        console.error('Open Groups Error:', JSON.stringify(info));
      }
    );

    return unsubscribe;
  }, [authLoading, user]);

  // Resolve active conversation or check if it's an open room the user hasn't joined yet
  const activeConversation = conversations.find((c) => c.id === convId);

  useEffect(() => {
    if (authLoading || !user || !convId) {
      setPreviewGroup(null);
      setPreviewStatus('idle');
      return;
    }

    if (activeConversation) {
      setPreviewGroup(null);
      setPreviewStatus('idle');
      return;
    }

    // Wait until initial conversations load finishes before checking non-member preview
    if (loading) return;

    let cancelled = false;
    setPreviewStatus('loading');

    (async () => {
      try {
        const snap = await getDoc(doc(db, 'conversations', convId));
        if (cancelled) return;
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as Conversation;
          if (data.accessMode === 'open') {
            setPreviewGroup(data);
            setPreviewStatus('open');
            return;
          }
        }
        setPreviewGroup(null);
        setPreviewStatus('denied');
      } catch {
        if (!cancelled) {
          setPreviewGroup(null);
          setPreviewStatus('denied');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, convId, activeConversation, loading]);

  // Listen to messages only when user is a participant of convId
  useEffect(() => {
    if (authLoading || !user || !convId || !activeConversation) {
      setMessages([]);
      setMessagesLoading(false);
      return;
    }

    setMessagesLoading(true);
    setChatError(null);

    const path = `conversations/${convId}/messages`;
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(200)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setMessages(snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Message)));
        setMessagesLoading(false);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
        console.error('Firestore Error:', JSON.stringify(info));
        setMessagesLoading(false);
        setChatError('Could not load messages for this conversation.');
      }
    );

    return unsubscribe;
  }, [authLoading, user, convId, activeConversation]);

  // Handle ?invite=<token>
  useEffect(() => {
    if (authLoading || !user || !inviteParam) {
      if (!inviteParam) {
        setPendingInvite(null);
        setInviteStatus('idle');
      }
      return;
    }

    let cancelled = false;
    setInviteStatus('loading');

    (async () => {
      try {
        const invSnap = await getDoc(doc(db, 'groupInvites', inviteParam));
        if (cancelled) return;

        if (!invSnap.exists()) {
          setPendingInvite(null);
          setInviteStatus('invalid');
          reportClientSecurityEvent('invalid_invite_attempt', 'Invalid or unknown group invite token attempted');
          return;
        }

        const inv = { id: invSnap.id, ...invSnap.data() } as GroupInvite;

        // If user is already a participant in this conversation, open it without consuming a one-time link
        if (conversations.some((c) => c.id === inv.convId)) {
          setSearchParams({});
          navigate(`/chat/${inv.convId}`, { replace: true });
          return;
        }

        if (!inv.active) {
          setPendingInvite(inv);
          setInviteStatus('used');
          return;
        }

        setPendingInvite(inv);
        setInviteStatus('valid');
      } catch (error) {
        const info = buildFirestoreErrorInfo(error, OperationType.GET, `groupInvites/${inviteParam}`);
        console.error('Invite lookup error:', JSON.stringify(info));
        if (!cancelled) {
          setPendingInvite(null);
          setInviteStatus('invalid');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authLoading, user, inviteParam, conversations, navigate, setSearchParams]);

  // Listen to creator's invite links for active group when Invite Modal is open
  useEffect(() => {
    if (!showInviteModal || !user || !convId || activeConversation?.createdBy !== user.uid) {
      return;
    }

    setInvitesLoading(true);
    const q = query(
      collection(db, 'groupInvites'),
      where('createdBy', '==', user.uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as GroupInvite))
          .filter((inv) => inv.convId === convId)
          .sort((a, b) => {
            const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
            const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
            return bTime - aTime;
          });
        setGroupInvites(list);
        setInvitesLoading(false);
      },
      (error) => {
        console.error(
          'Invite list error:',
          JSON.stringify(buildFirestoreErrorInfo(error, OperationType.LIST, 'groupInvites'))
        );
        setInvitesLoading(false);
      }
    );

    return unsubscribe;
  }, [showInviteModal, user, convId, activeConversation?.createdBy]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const loadUsersForGroup = async () => {
    if (!user) return;
    setUsersLoading(true);
    const path = 'publicProfiles';
    try {
      const snapshot = await getDocs(
        query(collection(db, path), where('isPublic', '==', true), limit(50))
      );
      const users = snapshot.docs
        .map((d) => ({ uid: d.id, ...d.data() } as UserSummary))
        .filter((u) => u.uid !== user.uid);
      setAvailableUsers(users);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
      console.error('Firestore Error:', JSON.stringify(info));
      setChatError('Could not load users.');
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (showCreateGroup && user) {
      loadUsersForGroup();
    }
  }, [showCreateGroup, user]);

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      setChatError('Could not copy link automatically. Please select and copy it.');
    }
  };

  const getInviteUrl = (token: string) => `${window.location.origin}/chat?invite=${token}`;
  const getOpenGroupUrl = (id: string) => `${window.location.origin}/chat/${id}`;

  const handleCreateGroup = async () => {
    if (!user || creatingGroup) return;

    setCreatingGroup(true);
    setChatError(null);

    try {
      const participants = Array.from(new Set([user.uid, ...selectedUsers]));
      const finalName = groupName.trim() || 'Untitled Group';
      const accessMode: 'open' | 'invite' = entranceMode === 'open' ? 'open' : 'invite';

      const convRef = doc(collection(db, 'conversations'));
      const batch = writeBatch(db);

      batch.set(convRef, {
        participants,
        type: 'group',
        accessMode,
        isGroup: true,
        name: finalName,
        description: groupDescription.trim(),
        lastMessage:
          accessMode === 'open'
            ? 'Open group created — anyone can join'
            : 'Private group created',
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
      });

      if (entranceMode === 'one-time' || entranceMode === 'permanent') {
        const token = generateInviteToken();
        const inviteRef = doc(db, 'groupInvites', token);
        batch.set(inviteRef, {
          convId: convRef.id,
          groupName: finalName,
          createdBy: user.uid,
          mode: entranceMode,
          active: true,
          usedCount: 0,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();

      setShowCreateGroup(false);
      setSelectedUsers([]);
      setGroupName('');
      setGroupDescription('');
      navigate(`/chat/${convRef.id}`);

      // Open the Invite & Access modal right away for invite-only groups so the creator can copy their link
      if (entranceMode !== 'open') {
        setShowInviteModal(true);
      }
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.CREATE, 'conversations');
      console.error('Firestore Error:', JSON.stringify(info));
      setChatError('Failed to create group chat.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleCreateInvite = async (mode: 'one-time' | 'permanent') => {
    if (!user || !activeConversation || creatingInvite) return;
    setCreatingInvite(true);
    setChatError(null);
    const token = generateInviteToken();
    try {
      const batch = writeBatch(db);
      // Ensure group is in invite mode if creator generates an invite, or keep open? Keeping current mode or letting them toggle is fine; invite works when accessMode === 'invite'.
      if (activeConversation.accessMode !== 'invite') {
        batch.update(doc(db, 'conversations', activeConversation.id), {
          accessMode: 'invite',
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'groupInvites', token), {
        convId: activeConversation.id,
        groupName: activeConversation.name || 'Group Chat',
        createdBy: user.uid,
        mode,
        active: true,
        usedCount: 0,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await copyToClipboard(getInviteUrl(token), token);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.CREATE, `groupInvites/${token}`);
      console.error('Create Invite Error:', JSON.stringify(info));
      setChatError('Failed to create invite link.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await updateDoc(doc(db, 'groupInvites', inviteId), {
        active: false,
      });
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.UPDATE, `groupInvites/${inviteId}`);
      console.error('Revoke Invite Error:', JSON.stringify(info));
      setChatError('Failed to revoke invite link.');
    }
  };

  const handleToggleAccessMode = async (newMode: 'open' | 'invite') => {
    if (!user || !activeConversation || activeConversation.createdBy !== user.uid) return;
    try {
      await updateDoc(doc(db, 'conversations', activeConversation.id), {
        accessMode: newMode,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      const info = buildFirestoreErrorInfo(
        error,
        OperationType.UPDATE,
        `conversations/${activeConversation.id}`
      );
      console.error('Update Access Mode Error:', JSON.stringify(info));
      setChatError('Failed to update group access mode.');
    }
  };

  const handleJoinOpenGroup = async (targetConvId: string) => {
    if (!user || joiningGroup) return;
    setJoiningGroup(true);
    setChatError(null);
    try {
      await updateDoc(doc(db, 'conversations', targetConvId), {
        participants: arrayUnion(user.uid),
      });
      setSidebarTab('my-chats');
      navigate(`/chat/${targetConvId}`);
    } catch (error) {
      const info = buildFirestoreErrorInfo(
        error,
        OperationType.UPDATE,
        `conversations/${targetConvId}`
      );
      console.error('Join Open Group Error:', JSON.stringify(info));
      setChatError('Could not join this group.');
    } finally {
      setJoiningGroup(false);
    }
  };

  const handleAcceptInvite = async () => {
    if (!user || !pendingInvite || joiningGroup) return;
    setJoiningGroup(true);
    setChatError(null);

    try {
      if (pendingInvite.mode === 'one-time') {
        const batch = writeBatch(db);
        batch.update(doc(db, 'groupInvites', pendingInvite.id), {
          active: false,
          usedCount: (pendingInvite.usedCount || 0) + 1,
          usedBy: user.uid,
          usedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'conversations', pendingInvite.convId), {
          participants: arrayUnion(user.uid),
          lastInviteId: pendingInvite.id,
        });
        await batch.commit();
      } else {
        await updateDoc(doc(db, 'conversations', pendingInvite.convId), {
          participants: arrayUnion(user.uid),
          lastInviteId: pendingInvite.id,
        });
      }

      const targetId = pendingInvite.convId;
      setPendingInvite(null);
      setInviteStatus('idle');
      setSearchParams({});
      navigate(`/chat/${targetId}`, { replace: true });
    } catch (error) {
      // Fallback: if the group was switched to 'open' after the invite was created, try open join
      try {
        const convSnap = await getDoc(doc(db, 'conversations', pendingInvite.convId));
        if (convSnap.exists() && convSnap.data().accessMode === 'open') {
          await updateDoc(doc(db, 'conversations', pendingInvite.convId), {
            participants: arrayUnion(user.uid),
          });
          const targetId = pendingInvite.convId;
          setPendingInvite(null);
          setInviteStatus('idle');
          setSearchParams({});
          navigate(`/chat/${targetId}`, { replace: true });
          return;
        }
      } catch {
        // Ignore fallback lookup failure
      }

      const info = buildFirestoreErrorInfo(
        error,
        OperationType.UPDATE,
        `conversations/${pendingInvite.convId}`
      );
      console.error('Accept Invite Error:', JSON.stringify(info));
      setChatError('This invite link could not be redeemed. It may have already been used or revoked.');
    } finally {
      setJoiningGroup(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !convId || !inputText.trim() || !activeConversation) return;

    const text = inputText.trim();
    setInputText('');
    setChatError(null);

    const messagesPath = `conversations/${convId}/messages`;

    try {
      await addDoc(collection(db, 'conversations', convId, 'messages'), {
        senderId: user.uid,
        senderName: profile?.displayName || user.displayName || 'Anonymous',
        text,
        createdAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'conversations', convId), {
        lastMessage: text,
        updatedAt: serverTimestamp(),
      });

      if (text.toLowerCase().includes('ai help') || text.toLowerCase().includes('suggest')) {
        handleAiHelp(text);
      }
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.WRITE, messagesPath);
      console.error('Firestore Error:', JSON.stringify(info));
      setInputText(text);
      setChatError('Could not send message. Please try again.');
    }
  };

  const handleAiHelp = async (userText: string) => {
    if (!user || !convId) return;
    setAiThinking(true);
    const messagesPath = `conversations/${convId}/messages`;
    try {
      const history = messages.slice(-14).map((m) => ({
        role: m.isAi || m.senderId === 'ai-assistant' ? 'model' : 'user',
        content: m.text.slice(0, 2000),
      }));

      const aiResponse = await generateChatResponse([
        ...history,
        { role: 'user', content: userText.slice(0, 2000) },
      ]);

      if (aiResponse) {
        await addDoc(collection(db, 'conversations', convId, 'messages'), {
          senderId: user.uid,
          senderName: 'AI Assistant',
          isAi: true,
          text: aiResponse,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.CREATE, messagesPath);
      console.error('AI / Firestore Error:', JSON.stringify(info));
    } finally {
      setAiThinking(false);
    }
  };

  const toggleSelectUser = (uid: string) => {
    setSelectedUsers((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 p-12 text-center">
        <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
        <p className="text-sm font-bold uppercase tracking-widest text-gray-400">Loading chats...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[40px] p-10 border border-gray-100 shadow-xl text-center space-y-6">
          <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center mx-auto">
            <MessageSquare className="w-9 h-9 text-indigo-600" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-gray-900 tracking-tight">
              {inviteParam ? 'Group Invite Waiting' : 'Sign in to Chat'}
            </h2>
            <p className="text-gray-500 font-medium">
              {inviteParam
                ? 'Sign in with Google to accept your group chat invitation.'
                : 'Sign in with Google to create group chats, join open rooms, and message others.'}
            </p>
          </div>
          <button
            onClick={signIn}
            className="w-full py-4 px-6 bg-gray-900 text-white rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-black transition-colors shadow-lg shadow-gray-200"
          >
            <LogIn className="w-5 h-5" />
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  const isCreator = Boolean(activeConversation && activeConversation.createdBy === user.uid);

  return (
    <div className="flex h-[calc(100vh-120px)] md:h-[calc(100vh-80px)] overflow-hidden bg-white">
      {/* Sidebar */}
      <div
        className={cn(
          'w-full md:w-96 border-r border-gray-100 flex flex-col z-10',
          convId || inviteParam ? 'hidden md:flex' : 'flex'
        )}
      >
        <div className="p-6 pb-4 border-b border-gray-100 space-y-4 bg-gray-50/50">
          <div className="flex justify-between items-center">
            <h2 className="text-2xl font-black text-gray-900 tracking-tighter">GROUPS & CHAT</h2>
            <button
              onClick={() => setShowCreateGroup(true)}
              aria-label="Create group chat"
              className="px-4 py-2.5 bg-indigo-600 text-white rounded-2xl hover:bg-indigo-700 transition-shadow shadow-lg shadow-indigo-100 flex items-center gap-2 text-xs font-bold uppercase tracking-wider"
            >
              <Plus className="w-4 h-4" />
              New Group
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-2xl">
            <button
              onClick={() => setSidebarTab('my-chats')}
              className={cn(
                'py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5',
                sidebarTab === 'my-chats'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              My Chats ({conversations.length})
            </button>
            <button
              onClick={() => setSidebarTab('discover')}
              className={cn(
                'py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5',
                sidebarTab === 'discover'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              )}
            >
              <Compass className="w-3.5 h-3.5" />
              Open Rooms ({openGroups.length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 p-2">
          {sidebarTab === 'my-chats' ? (
            conversations.length === 0 ? (
              <div className="p-10 text-center text-gray-400 space-y-4">
                <MessageSquare className="w-8 h-8 mx-auto opacity-20" />
                <p className="text-sm font-medium">No conversations yet</p>
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => setShowCreateGroup(true)}
                    className="px-4 py-2.5 bg-indigo-50 text-indigo-600 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-colors"
                  >
                    Create Your Own Group
                  </button>
                  {openGroups.length > 0 && (
                    <button
                      onClick={() => setSidebarTab('discover')}
                      className="px-4 py-2.5 bg-gray-100 text-gray-700 rounded-xl text-xs font-bold hover:bg-gray-200 transition-colors"
                    >
                      Browse Open Rooms ({openGroups.length})
                    </button>
                  )}
                </div>
              </div>
            ) : (
              conversations.map((conv) => (
                <button
                  key={conv.id}
                  onClick={() => {
                    if (inviteParam) setSearchParams({});
                    navigate(`/chat/${conv.id}`);
                  }}
                  className={cn(
                    'w-full p-5 text-left rounded-[28px] transition-all flex items-center gap-4 group',
                    convId === conv.id
                      ? 'bg-gray-900 text-white shadow-xl shadow-gray-200'
                      : 'hover:bg-indigo-50/50 text-gray-900'
                  )}
                >
                  <div
                    className={cn(
                      'w-12 h-12 rounded-2xl flex items-center justify-center transition-colors shrink-0',
                      convId === conv.id ? 'bg-white/10' : 'bg-gray-100 group-hover:bg-white shadow-sm'
                    )}
                  >
                    {conv.accessMode === 'open' ? (
                      <Globe className={cn('w-5 h-5', convId === conv.id ? 'text-emerald-300' : 'text-emerald-600')} />
                    ) : conv.isGroup ? (
                      <Users className={cn('w-5 h-5', convId === conv.id ? 'text-white' : 'text-indigo-600')} />
                    ) : (
                      <UserIcon className="w-5 h-5 text-gray-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-center gap-2 mb-1">
                      <span className="font-bold truncate text-base">
                        {conv.name || (conv.isGroup ? 'Group Chat' : `Chat ${conv.id.slice(0, 4)}`)}
                      </span>
                      <span
                        className={cn(
                          'text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg shrink-0',
                          convId === conv.id
                            ? 'bg-white/20 text-white'
                            : conv.accessMode === 'open'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-indigo-50 text-indigo-600'
                        )}
                      >
                        {conv.accessMode === 'open' ? 'Open' : conv.accessMode === 'invite' ? 'Invite' : conv.type}
                      </span>
                    </div>
                    <p
                      className={cn(
                        'text-xs truncate font-medium',
                        convId === conv.id ? 'text-gray-300' : 'text-gray-500'
                      )}
                    >
                      {conv.lastMessage}
                    </p>
                  </div>
                </button>
              ))
            )
          ) : openGroups.length === 0 ? (
            <div className="p-10 text-center text-gray-400 space-y-4">
              <Globe className="w-8 h-8 mx-auto opacity-20" />
              <p className="text-sm font-medium">No open rooms yet</p>
              <button
                onClick={() => {
                  setEntranceMode('open');
                  setShowCreateGroup(true);
                }}
                className="px-4 py-2.5 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-bold hover:bg-emerald-100 transition-colors"
              >
                Create an Open Room
              </button>
            </div>
          ) : (
            openGroups.map((group) => {
              const isMember = group.participants.includes(user.uid);
              return (
                <div
                  key={group.id}
                  className={cn(
                    'p-5 rounded-[28px] border transition-all space-y-3',
                    convId === group.id
                      ? 'bg-indigo-50/70 border-indigo-200'
                      : 'bg-white border-gray-100 hover:border-gray-200'
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4 text-emerald-600 shrink-0" />
                        <h3 className="font-bold text-gray-900 truncate">{group.name || 'Open Group'}</h3>
                      </div>
                      {group.description && (
                        <p className="text-xs text-gray-500 mt-1 line-clamp-2">{group.description}</p>
                      )}
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 shrink-0">
                      {group.participants.length} {group.participants.length === 1 ? 'member' : 'members'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                      Free Entrance
                    </span>
                    {isMember ? (
                      <button
                        onClick={() => navigate(`/chat/${group.id}`)}
                        className="px-4 py-2 bg-gray-900 text-white rounded-xl text-xs font-bold hover:bg-black transition-colors"
                      >
                        Open Chat
                      </button>
                    ) : (
                      <button
                        onClick={() => handleJoinOpenGroup(group.id)}
                        disabled={joiningGroup}
                        className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors disabled:opacity-50"
                      >
                        {joiningGroup ? 'Joining...' : 'Join Free'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div
        className={cn(
          'flex-1 flex flex-col bg-gray-50 relative',
          !convId && !inviteParam ? 'hidden md:flex items-center justify-center' : 'flex'
        )}
      >
        {chatError && (
          <div className="m-4 px-4 py-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl flex items-center justify-between gap-3 text-sm z-30">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{chatError}</span>
            </div>
            <button onClick={() => setChatError(null)} className="text-red-500 hover:text-red-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Invite link acceptance view */}
        {inviteParam ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white rounded-[40px] p-10 border border-gray-100 shadow-xl text-center space-y-6">
              {inviteStatus === 'loading' ? (
                <>
                  <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mx-auto" />
                  <p className="text-sm font-bold uppercase tracking-widest text-gray-400">
                    Verifying invite link...
                  </p>
                </>
              ) : inviteStatus === 'valid' && pendingInvite ? (
                <>
                  <div className="w-20 h-20 bg-indigo-50 rounded-3xl flex items-center justify-center mx-auto">
                    {pendingInvite.mode === 'one-time' ? (
                      <KeyRound className="w-9 h-9 text-amber-600" />
                    ) : (
                      <Link2 className="w-9 h-9 text-indigo-600" />
                    )}
                  </div>
                  <div className="space-y-2">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-lg bg-indigo-50 text-indigo-600">
                      {pendingInvite.mode === 'one-time' ? 'One-Time Use Invite' : 'Permanent Invite Link'}
                    </span>
                    <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                      Join {pendingInvite.groupName}
                    </h2>
                    <p className="text-sm text-gray-500 font-medium">
                      {pendingInvite.mode === 'one-time'
                        ? 'This link can only be used once. Joining will claim it for your account.'
                        : 'You have been invited to join this group chat.'}
                    </p>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        setSearchParams({});
                        setPendingInvite(null);
                      }}
                      className="flex-1 py-4 px-5 bg-gray-100 text-gray-700 rounded-2xl font-bold hover:bg-gray-200 transition-colors"
                    >
                      Dismiss
                    </button>
                    <button
                      onClick={handleAcceptInvite}
                      disabled={joiningGroup}
                      className="flex-1 py-4 px-5 bg-gray-900 text-white rounded-2xl font-bold hover:bg-black transition-colors disabled:opacity-50"
                    >
                      {joiningGroup ? 'Joining...' : 'Join Group'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-20 h-20 bg-red-50 rounded-3xl flex items-center justify-center mx-auto">
                    <AlertCircle className="w-9 h-9 text-red-500" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                      {inviteStatus === 'used' ? 'Invite Already Used' : 'Invalid Invite Link'}
                    </h2>
                    <p className="text-sm text-gray-500 font-medium">
                      {inviteStatus === 'used'
                        ? 'This one-time invite link has already been redeemed or revoked by the group owner.'
                        : 'We could not find an active group invitation for this link.'}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setSearchParams({});
                      navigate('/chat');
                    }}
                    className="w-full py-4 px-6 bg-gray-900 text-white rounded-2xl font-bold hover:bg-black transition-colors"
                  >
                    Back to Chats
                  </button>
                </>
              )}
            </div>
          </div>
        ) : !convId ? (
          <div className="text-center space-y-6 max-w-sm px-6">
            <div className="w-24 h-24 bg-white rounded-[40px] shadow-2xl shadow-indigo-100 flex items-center justify-center mx-auto">
              <MessageSquare className="w-10 h-10 text-indigo-600" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-black tracking-tight text-gray-900">Group Chats & Rooms</h2>
              <p className="text-gray-500 font-medium leading-relaxed">
                Create your own group with a one-time link, permanent link, or free entrance—even before anyone else joins.
              </p>
            </div>
            <button
              onClick={() => setShowCreateGroup(true)}
              className="px-6 py-4 bg-gray-900 text-white rounded-2xl font-bold text-sm hover:bg-black transition-colors inline-flex items-center gap-2 shadow-lg shadow-gray-200"
            >
              <Plus className="w-4 h-4" />
              Create Group Chat
            </button>
          </div>
        ) : !activeConversation ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white rounded-[40px] p-10 border border-gray-100 shadow-xl text-center space-y-6">
              {previewStatus === 'loading' ? (
                <>
                  <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mx-auto" />
                  <p className="text-sm font-bold uppercase tracking-widest text-gray-400">
                    Checking room access...
                  </p>
                </>
              ) : previewStatus === 'open' && previewGroup ? (
                <>
                  <div className="w-20 h-20 bg-emerald-50 rounded-3xl flex items-center justify-center mx-auto">
                    <Globe className="w-9 h-9 text-emerald-600" />
                  </div>
                  <div className="space-y-2">
                    <span className="inline-block text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700">
                      Free Entrance • {previewGroup.participants.length}{' '}
                      {previewGroup.participants.length === 1 ? 'member' : 'members'}
                    </span>
                    <h2 className="text-2xl font-black text-gray-900 tracking-tight">
                      {previewGroup.name || 'Open Group'}
                    </h2>
                    {previewGroup.description && (
                      <p className="text-sm text-gray-500 font-medium">{previewGroup.description}</p>
                    )}
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => navigate('/chat')}
                      className="flex-1 py-4 px-5 bg-gray-100 text-gray-700 rounded-2xl font-bold hover:bg-gray-200 transition-colors"
                    >
                      Back
                    </button>
                    <button
                      onClick={() => handleJoinOpenGroup(previewGroup.id)}
                      disabled={joiningGroup}
                      className="flex-1 py-4 px-5 bg-emerald-600 text-white rounded-2xl font-bold hover:bg-emerald-700 transition-colors disabled:opacity-50"
                    >
                      {joiningGroup ? 'Joining...' : 'Join Group'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-20 h-20 bg-gray-100 rounded-3xl flex items-center justify-center mx-auto">
                    <Lock className="w-9 h-9 text-gray-500" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-2xl font-black text-gray-900 tracking-tight">Private Group</h2>
                    <p className="text-sm text-gray-500 font-medium">
                      You need an invite link from the group owner to enter this conversation.
                    </p>
                  </div>
                  <button
                    onClick={() => navigate('/chat')}
                    className="w-full py-4 px-6 bg-gray-900 text-white rounded-2xl font-bold hover:bg-black transition-colors"
                  >
                    Back to Chats
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <header className="p-5 md:p-6 bg-white border-b border-gray-100 flex items-center gap-4 shadow-sm z-20">
              <button
                onClick={() => navigate('/chat')}
                className="md:hidden p-3 bg-gray-50 text-gray-500 rounded-2xl"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 border-2 border-white flex items-center justify-center shadow-sm shrink-0">
                {activeConversation.accessMode === 'open' ? (
                  <Globe className="w-6 h-6 text-emerald-600" />
                ) : activeConversation.isGroup ? (
                  <Users className="w-6 h-6 text-indigo-600" />
                ) : (
                  <UserIcon className="w-6 h-6 text-gray-400" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-black text-gray-900 text-lg uppercase tracking-tight leading-none truncate">
                  {activeConversation.name || 'Conversation'}
                </h3>
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  <div className="w-2 h-2 rounded-full bg-green-500" />
                  <p className="text-[10px] font-black uppercase text-gray-400 tracking-widest">
                    {activeConversation.participants.length}{' '}
                    {activeConversation.participants.length === 1 ? 'member' : 'members'} •{' '}
                    {activeConversation.accessMode === 'open' ? 'Free Entrance' : 'Invite Only'}
                  </p>
                </div>
              </div>

              {(isCreator || activeConversation.accessMode === 'open') && (
                <button
                  onClick={() => setShowInviteModal(true)}
                  className="px-4 py-2.5 bg-indigo-50 text-indigo-700 rounded-2xl hover:bg-indigo-100 transition-colors flex items-center gap-2 text-xs font-bold uppercase tracking-wider shrink-0"
                >
                  <Link2 className="w-4 h-4" />
                  <span className="hidden sm:inline">{isCreator ? 'Invites & Access' : 'Share Link'}</span>
                </button>
              )}
            </header>

            <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6 custom-scrollbar">
              {messagesLoading ? (
                <div className="h-full flex items-center justify-center">
                  <div className="w-8 h-8 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
                </div>
              ) : messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 space-y-3">
                  <MessageSquare className="w-8 h-8 opacity-30" />
                  <p className="text-sm font-medium max-w-xs">
                    {activeConversation.participants.length === 1
                      ? 'You are the first one here! Send a welcome message or invite others using the button above.'
                      : 'No messages in this conversation yet. Say hello!'}
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isAiMessage = Boolean(msg.isAi || msg.senderId === 'ai-assistant');
                  const isOwnMessage = !isAiMessage && msg.senderId === user.uid;

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex flex-col group',
                        isOwnMessage ? 'items-end' : 'items-start',
                        isAiMessage && 'mx-auto items-center max-w-[90%]'
                      )}
                    >
                      {!isOwnMessage && !isAiMessage && (
                        <span className="text-[10px] font-black uppercase text-gray-400 mb-2 ml-1 tracking-widest">
                          {msg.senderName}
                        </span>
                      )}
                      <div
                        className={cn(
                          'p-5 rounded-[28px] text-[15px] leading-relaxed shadow-sm transition-all hover:shadow-md',
                          isOwnMessage
                            ? 'bg-gray-900 text-white rounded-tr-none'
                            : isAiMessage
                              ? 'bg-white border-2 border-indigo-100 text-indigo-900 rounded-[32px] italic shadow-indigo-50'
                              : 'bg-white text-gray-900 rounded-tl-none border border-gray-100'
                        )}
                      >
                        {isAiMessage && (
                          <div className="flex items-center gap-2 mb-3 pb-2 border-b border-indigo-50">
                            <Sparkles className="w-4 h-4 text-indigo-600" />
                            <span className="text-[10px] font-black uppercase text-indigo-600 tracking-tighter">
                              AI Assistant
                            </span>
                          </div>
                        )}
                        {msg.text}
                      </div>
                      {msg.createdAt?.toDate && (
                        <span className="text-[10px] text-gray-400 mt-2 font-black uppercase tracking-tighter opacity-0 group-hover:opacity-100 transition-opacity">
                          {format(msg.createdAt.toDate(), 'HH:mm • MMM d')}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
              {aiThinking && (
                <div className="flex justify-center">
                  <div className="px-6 py-3 bg-white border border-indigo-100 text-indigo-600 rounded-full text-[10px] font-black uppercase tracking-widest animate-pulse shadow-sm">
                    Assistant Engine Processing...
                  </div>
                </div>
              )}
              <div ref={scrollRef} />
            </div>

            <form onSubmit={handleSendMessage} className="p-6 md:p-8 bg-white border-t border-gray-100 z-20">
              <div className="flex gap-4 items-center bg-gray-50 p-2 rounded-[32px] border border-gray-100 focus-within:ring-2 focus-within:ring-indigo-500 transition-all">
                <input
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Type a message... (ask 'ai help')"
                  className="flex-1 p-4 bg-transparent outline-none text-[15px] font-medium"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="p-4 bg-gray-900 text-white rounded-[24px] hover:bg-black transition-all shadow-xl shadow-gray-200 disabled:opacity-20"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* Create Group Modal */}
      <AnimatePresence>
        {showCreateGroup && (
          <div className="fixed inset-0 bg-gray-900/40 backdrop-blur-md z-[100] flex items-end md:items-center justify-center p-0 md:p-6">
            <motion.div
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="bg-white rounded-t-[48px] md:rounded-[48px] w-full max-w-2xl h-[90vh] md:h-auto md:max-h-[85vh] flex flex-col shadow-2xl"
            >
              <div className="p-8 border-b border-gray-50 flex justify-between items-center shrink-0">
                <div>
                  <h2 className="text-3xl font-black text-gray-900 tracking-tighter">CREATE GROUP</h2>
                  <p className="text-gray-500 font-medium">Start your own room — invite now or later</p>
                </div>
                <button
                  onClick={() => setShowCreateGroup(false)}
                  className="p-4 bg-gray-50 text-gray-400 rounded-3xl hover:text-gray-600 transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 space-y-8">
                <div className="space-y-4">
                  <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-1">
                    Group Details
                  </label>
                  <input
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    maxLength={100}
                    placeholder="Group name (e.g. Design Hangout)"
                    className="w-full p-5 bg-gray-50 rounded-[28px] outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                  <input
                    value={groupDescription}
                    onChange={(e) => setGroupDescription(e.target.value)}
                    maxLength={300}
                    placeholder="Short description or topic (optional)"
                    className="w-full p-4 bg-gray-50 rounded-[24px] outline-none focus:ring-2 focus:ring-indigo-500 text-sm font-medium"
                  />
                </div>

                <div className="space-y-3">
                  <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-1">
                    Who Can Enter?
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {[
                      {
                        id: 'open' as const,
                        title: 'Free Entrance',
                        desc: 'Open for everyone to discover and join',
                        icon: <Globe className="w-5 h-5 text-emerald-600" />,
                      },
                      {
                        id: 'permanent' as const,
                        title: 'Permanent Link',
                        desc: 'Invite-only with a reusable link',
                        icon: <Link2 className="w-5 h-5 text-indigo-600" />,
                      },
                      {
                        id: 'one-time' as const,
                        title: 'One-Time Link',
                        desc: 'Single-use link (expires after 1 join)',
                        icon: <KeyRound className="w-5 h-5 text-amber-600" />,
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEntranceMode(opt.id)}
                        className={cn(
                          'p-4 rounded-3xl text-left border transition-all space-y-2',
                          entranceMode === opt.id
                            ? 'bg-indigo-50/70 border-indigo-400 shadow-sm'
                            : 'bg-white border-gray-100 hover:border-gray-200'
                        )}
                      >
                        <div className="flex items-center justify-between">
                          {opt.icon}
                          {entranceMode === opt.id && (
                            <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                          )}
                        </div>
                        <div>
                          <div className="font-bold text-sm text-gray-900">{opt.title}</div>
                          <div className="text-xs text-gray-500 leading-snug mt-0.5">{opt.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-end px-1">
                    <label className="text-xs font-black uppercase tracking-widest text-gray-400">
                      Add Initial Members (Optional)
                    </label>
                    <span className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">
                      {selectedUsers.length} Selected
                    </span>
                  </div>
                  {usersLoading ? (
                    <div className="p-6 text-center text-sm text-gray-400">Loading users...</div>
                  ) : availableUsers.length === 0 ? (
                    <div className="p-6 text-center text-sm text-gray-400 bg-gray-50 rounded-3xl">
                      No other users found yet — you can create the group empty and share the link!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {availableUsers.map((u) => (
                        <button
                          key={u.uid}
                          type="button"
                          onClick={() => toggleSelectUser(u.uid)}
                          className={cn(
                            'p-4 rounded-[28px] text-left transition-all flex items-center gap-4 border',
                            selectedUsers.includes(u.uid)
                              ? 'bg-indigo-50 border-indigo-200'
                              : 'bg-white border-gray-100 hover:border-gray-200'
                          )}
                        >
                          <div className="w-11 h-11 rounded-2xl bg-white shadow-sm flex items-center justify-center overflow-hidden border border-gray-50">
                            {u.photoURL ? (
                              <img
                                src={u.photoURL}
                                alt={u.displayName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <UserIcon className="text-gray-300 w-5 h-5" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-gray-900 truncate text-sm">{u.displayName}</p>
                            <p className="text-[10px] font-bold text-gray-400 uppercase">Member</p>
                          </div>
                          {selectedUsers.includes(u.uid) && (
                            <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-8 border-t border-gray-50 flex gap-4 shrink-0">
                <button
                  onClick={handleCreateGroup}
                  disabled={creatingGroup}
                  className="flex-1 py-5 bg-gray-900 text-white rounded-[32px] font-black text-lg flex items-center justify-center gap-3 shadow-2xl shadow-gray-200 hover:bg-black transition-colors disabled:opacity-40"
                >
                  <Users className="w-6 h-6" />
                  {creatingGroup ? 'CREATING GROUP...' : 'CREATE GROUP CHAT'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Group Access & Invites Modal */}
      <AnimatePresence>
        {showInviteModal && activeConversation && (
          <div className="fixed inset-0 bg-gray-900/40 backdrop-blur-md z-[100] flex items-end md:items-center justify-center p-0 md:p-6">
            <motion.div
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 100, opacity: 0 }}
              className="bg-white rounded-t-[48px] md:rounded-[48px] w-full max-w-xl max-h-[85vh] flex flex-col shadow-2xl"
            >
              <div className="p-8 border-b border-gray-50 flex justify-between items-center shrink-0">
                <div>
                  <h2 className="text-2xl font-black text-gray-900 tracking-tighter">
                    {isCreator ? 'GROUP INVITES & ACCESS' : 'SHARE GROUP'}
                  </h2>
                  <p className="text-sm text-gray-500 font-medium truncate">
                    {activeConversation.name || 'Group Chat'}
                  </p>
                </div>
                <button
                  onClick={() => setShowInviteModal(false)}
                  className="p-3.5 bg-gray-50 text-gray-400 rounded-2xl hover:text-gray-600 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-8 space-y-6">
                {isCreator && (
                  <div className="space-y-3">
                    <label className="text-xs font-black uppercase tracking-widest text-gray-400">
                      Entrance Mode
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        onClick={() => handleToggleAccessMode('open')}
                        className={cn(
                          'p-4 rounded-2xl border text-left transition-all space-y-1',
                          activeConversation.accessMode === 'open'
                            ? 'bg-emerald-50 border-emerald-400'
                            : 'bg-white border-gray-100 hover:border-gray-200'
                        )}
                      >
                        <div className="flex items-center gap-2 font-bold text-sm text-gray-900">
                          <Globe className="w-4 h-4 text-emerald-600" />
                          Free Entrance
                        </div>
                        <p className="text-xs text-gray-500">Everyone can find and join freely</p>
                      </button>

                      <button
                        onClick={() => handleToggleAccessMode('invite')}
                        className={cn(
                          'p-4 rounded-2xl border text-left transition-all space-y-1',
                          activeConversation.accessMode !== 'open'
                            ? 'bg-indigo-50 border-indigo-400'
                            : 'bg-white border-gray-100 hover:border-gray-200'
                        )}
                      >
                        <div className="flex items-center gap-2 font-bold text-sm text-gray-900">
                          <Lock className="w-4 h-4 text-indigo-600" />
                          Invite Only
                        </div>
                        <p className="text-xs text-gray-500">Requires an active invite link</p>
                      </button>
                    </div>
                  </div>
                )}

                {activeConversation.accessMode === 'open' && (
                  <div className="p-5 bg-emerald-50/70 border border-emerald-200 rounded-3xl space-y-3">
                    <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                      <Globe className="w-4 h-4" />
                      Direct Free-Entrance Link
                    </div>
                    <p className="text-xs text-emerald-700">
                      Anyone signed in can open this link and join your group immediately.
                    </p>
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={getOpenGroupUrl(activeConversation.id)}
                        className="flex-1 px-3 py-2.5 bg-white rounded-xl text-xs font-mono text-gray-600 border border-emerald-100"
                      />
                      <button
                        onClick={() =>
                          copyToClipboard(getOpenGroupUrl(activeConversation.id), 'open-url')
                        }
                        className="px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors flex items-center gap-1.5"
                      >
                        {copiedId === 'open-url' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copiedId === 'open-url' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}

                {isCreator && (
                  <>
                    <div className="space-y-3">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400">
                        Generate Invite Link
                      </label>
                      {activeConversation.accessMode === 'open' && (
                        <p className="text-xs text-gray-500">
                          Creating an invite link switches this room to Invite Only.
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          onClick={() => handleCreateInvite('one-time')}
                          disabled={creatingInvite}
                          className="p-4 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                        >
                          <KeyRound className="w-4 h-4" />
                          New One-Time Link
                        </button>
                        <button
                          onClick={() => handleCreateInvite('permanent')}
                          disabled={creatingInvite}
                          className="p-4 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                        >
                          <Link2 className="w-4 h-4" />
                          New Permanent Link
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="text-xs font-black uppercase tracking-widest text-gray-400">
                        Your Invite Links
                      </label>
                      {invitesLoading ? (
                        <div className="p-6 text-center text-xs text-gray-400">Loading links...</div>
                      ) : groupInvites.length === 0 ? (
                        <div className="p-6 text-center text-xs text-gray-400 bg-gray-50 rounded-2xl">
                          No invite links created yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {groupInvites.map((inv) => {
                            const url = getInviteUrl(inv.id);
                            const statusLabel = inv.active
                              ? 'Active'
                              : inv.usedCount > 0
                                ? 'Used'
                                : 'Revoked';

                            return (
                              <div
                                key={inv.id}
                                className="p-4 rounded-2xl border border-gray-100 bg-gray-50/70 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={cn(
                                        'text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md',
                                        inv.mode === 'one-time'
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-indigo-100 text-indigo-800'
                                      )}
                                    >
                                      {inv.mode === 'one-time' ? 'One-Time' : 'Permanent'}
                                    </span>
                                    <span
                                      className={cn(
                                        'text-[10px] font-bold uppercase tracking-wider',
                                        inv.active ? 'text-emerald-600' : 'text-gray-400'
                                      )}
                                    >
                                      {statusLabel}
                                    </span>
                                  </div>
                                  <p className="text-xs font-mono text-gray-500 truncate">{url}</p>
                                </div>

                                {inv.active && (
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      onClick={() => copyToClipboard(url, inv.id)}
                                      className="px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-100 flex items-center gap-1"
                                    >
                                      {copiedId === inv.id ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                      {copiedId === inv.id ? 'Copied' : 'Copy'}
                                    </button>
                                    <button
                                      onClick={() => handleRevokeInvite(inv.id)}
                                      title="Revoke invite link"
                                      className="p-2 bg-white border border-gray-200 rounded-xl text-gray-400 hover:text-red-600 hover:border-red-200 transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
