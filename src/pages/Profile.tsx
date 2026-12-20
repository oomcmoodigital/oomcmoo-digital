import { useAuth } from '../contexts/AuthContext';
import { useWallet } from '../contexts/WalletContext';
import { useState, useEffect, type ReactNode, type ChangeEvent } from 'react';
import { useParams } from 'react-router-dom';
import {
  db,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { motion, AnimatePresence } from 'motion/react';
import {
  User,
  Mail,
  Shield,
  Save,
  Camera,
  MapPin,
  Hash,
  X,
  Plus,
  LogIn,
  Wallet,
  Settings2,
  Cloud,
  ExternalLink,
} from 'lucide-react';
import { shortenAddress, networkDisplayName, type WalletNetwork } from '../lib/wallets';
import { isMegaUrl, compressImageToDataUrl } from '../lib/media';
import { MegaCloudCard } from '../components/MegaCloudCard';
import { ProfileContentSection } from '../components/ProfileContentSection';
import { cn } from '../lib/utils';

interface ViewedProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  role?: 'user' | 'admin';
  bio?: string;
  age?: number;
  gender?: string;
  interests?: string[];
  location?: string;
  walletAddress?: string;
  walletProvider?: string;
  walletNetwork?: WalletNetwork;
  megaFolderUrl?: string;
}

export default function Profile() {
  const { userId: paramUserId } = useParams();
  const { profile, user, loading, signIn } = useAuth();
  const { wallet, openWalletModal } = useWallet();

  const isOwnProfile = !paramUserId || (Boolean(user) && paramUserId === user?.uid);

  const [viewedProfile, setViewedProfile] = useState<ViewedProfile | null>(null);
  const [viewedLoading, setViewedLoading] = useState(false);

  const [showEditPanel, setShowEditPanel] = useState(false);
  const [bio, setBio] = useState(profile?.bio || '');
  const [age, setAge] = useState(profile?.age || 18);
  const [gender, setGender] = useState(profile?.gender || 'other');
  const [location, setLocation] = useState(profile?.location || '');
  const [interests, setInterests] = useState<string[]>(profile?.interests || []);
  const [newInterest, setNewInterest] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (profile && isOwnProfile) {
      setBio(profile.bio || '');
      setAge(profile.age || 18);
      setGender(profile.gender || 'other');
      setLocation(profile.location || '');
      setInterests(profile.interests || []);
    }
  }, [profile, isOwnProfile]);

  useEffect(() => {
    if (isOwnProfile || !paramUserId) {
      setViewedProfile(null);
      setViewedLoading(false);
      return;
    }

    let cancelled = false;
    setViewedLoading(true);
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'publicProfiles', paramUserId));
        if (!cancelled) {
          setViewedProfile(snap.exists() ? (snap.data() as ViewedProfile) : null);
        }
      } catch (error) {
        console.error(
          'Firestore Error:',
          JSON.stringify(buildFirestoreErrorInfo(error, OperationType.GET, `publicProfiles/${paramUserId}`))
        );
        if (!cancelled) setViewedProfile(null);
      } finally {
        if (!cancelled) setViewedLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOwnProfile, paramUserId]);

  const handleSave = async () => {
    if (!user || !isOwnProfile) return;
    setSaving(true);
    setStatusMessage(null);
    const path = `users/${user.uid}`;
    const safeBio = bio.trim().slice(0, 1000);
    const safeLocation = location.trim().slice(0, 120);
    const safeInterests = interests.slice(0, 30).map((i) => i.slice(0, 60));
    const safeAge = Math.min(130, Math.max(13, Math.round(Number(age) || 18)));
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        bio: safeBio,
        age: safeAge,
        gender,
        location: safeLocation,
        interests: safeInterests,
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'publicProfiles', user.uid),
        {
          uid: user.uid,
          displayName: (profile?.displayName || user.displayName || 'Anonymous').slice(0, 100),
          isPublic: true,
          bio: safeBio,
          location: safeLocation,
          interests: safeInterests,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setStatusMessage({ type: 'success', text: 'Profile updated successfully.' });
      setShowEditPanel(false);
    } catch (error) {
      console.error('Firestore Error:', JSON.stringify(buildFirestoreErrorInfo(error, OperationType.UPDATE, path)));
      setStatusMessage({ type: 'error', text: 'Failed to save profile. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAvatar = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !isOwnProfile) return;
    if (!file.type.startsWith('image/')) {
      setStatusMessage({ type: 'error', text: 'Please select an image file (JPG, PNG, or WebP).' });
      return;
    }
    setUploadingAvatar(true);
    setStatusMessage(null);
    const path = `users/${user.uid}`;
    try {
      const compressed = await compressImageToDataUrl(file);
      await updateDoc(doc(db, 'users', user.uid), {
        photoURL: compressed,
        updatedAt: serverTimestamp(),
      });
      await setDoc(
        doc(db, 'publicProfiles', user.uid),
        {
          uid: user.uid,
          displayName: (profile?.displayName || user.displayName || 'Anonymous').slice(0, 100),
          isPublic: true,
          photoURL: compressed,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setStatusMessage({ type: 'success', text: 'Profile photo updated!' });
    } catch (error) {
      console.error(
        'Firestore Error:',
        JSON.stringify(buildFirestoreErrorInfo(error, OperationType.UPDATE, path))
      );
      setStatusMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to upload profile photo.',
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const addInterest = () => {
    if (newInterest.trim() && !interests.includes(newInterest.trim())) {
      setInterests([...interests, newInterest.trim()]);
      setNewInterest('');
    }
  };

  const removeInterest = (interest: string) => {
    setInterests(interests.filter((i) => i !== interest));
  };

  if (loading || viewedLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4">
        <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
        <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Loading Profile...</p>
      </div>
    );
  }

  if (isOwnProfile && (!user || !profile)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[40px] p-10 border border-gray-100 shadow-xl text-center space-y-6">
          <h2 className="text-2xl font-black text-gray-900">Sign in to View Profile</h2>
          <p className="text-sm text-gray-500 font-medium">
            Sign in with Google to customize your profile, post pictures, stories, and videos, and connect a Web3 wallet.
          </p>
          <button
            onClick={signIn}
            className="w-full py-4 px-6 bg-gray-900 text-white rounded-2xl font-bold flex items-center justify-center gap-3 hover:bg-black transition-colors"
          >
            <LogIn className="w-5 h-5" />
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  const activeProfile: ViewedProfile | null = isOwnProfile ? profile : viewedProfile;

  if (!activeProfile) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[40px] p-10 border border-gray-100 shadow-xl text-center space-y-3">
          <h2 className="text-2xl font-black text-gray-900">Profile Not Found</h2>
          <p className="text-sm text-gray-500">
            {user ? 'This user profile could not be found.' : 'Sign in with Google to view user profiles.'}
          </p>
          {!user && (
            <button
              onClick={signIn}
              className="mt-2 px-6 py-3 bg-gray-900 text-white rounded-2xl text-sm font-bold"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </div>
    );
  }

  const displayBio = isOwnProfile ? bio : activeProfile.bio;
  const displayLocation = isOwnProfile ? location : activeProfile.location;
  const displayInterests = isOwnProfile ? interests : activeProfile.interests || [];
  const connectedAddress = isOwnProfile ? wallet?.address || activeProfile.walletAddress : activeProfile.walletAddress;
  const connectedNetwork = isOwnProfile ? wallet?.network || activeProfile.walletNetwork : activeProfile.walletNetwork;

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-8 pb-24">
      {/* Header Section */}
      <header className="flex flex-col md:flex-row items-center gap-7 bg-white p-7 md:p-8 rounded-[40px] shadow-sm border border-gray-100">
        <div className="relative group shrink-0">
          <motion.div
            whileHover={{ scale: 1.05 }}
            className="w-28 h-28 md:w-32 md:h-32 rounded-[44px] overflow-hidden shadow-xl bg-indigo-50 border-4 border-white flex items-center justify-center"
          >
            {activeProfile.photoURL ? (
              <img
                src={activeProfile.photoURL}
                alt={activeProfile.displayName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-12 h-12 text-indigo-300" />
            )}
          </motion.div>
          {isOwnProfile && (
            <label
              aria-label="Upload profile photo"
              title="Upload profile photo"
              className={cn(
                'absolute -bottom-2 -right-2 p-2.5 bg-sky-600 text-white rounded-2xl shadow-xl hover:bg-sky-700 transition-colors cursor-pointer',
                uploadingAvatar && 'opacity-60 pointer-events-none'
              )}
            >
              <Camera className="w-4 h-4" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadAvatar}
                disabled={uploadingAvatar}
              />
            </label>
          )}
        </div>

        <div className="flex-1 text-center md:text-left space-y-3 min-w-0">
          <div className="space-y-1">
            <h1 className="baseball-title text-4xl md:text-5xl truncate">
              {activeProfile.displayName}
            </h1>
            {isOwnProfile && activeProfile.email && (
              <p className="text-sm text-gray-500 font-medium flex items-center justify-center md:justify-start gap-2">
                <Mail className="w-4 h-4 shrink-0" />
                <span className="truncate">{activeProfile.email}</span>
              </p>
            )}
            {displayBio && <p className="text-sm text-gray-600 leading-relaxed pt-1">{displayBio}</p>}
          </div>

          <div className="flex flex-wrap justify-center md:justify-start gap-2 pt-1">
            {activeProfile.role && (
              <Badge icon={<Shield className="w-3 h-3" />} label={activeProfile.role} color="bg-indigo-50 text-indigo-600" />
            )}
            <Badge
              icon={<MapPin className="w-3 h-3" />}
              label={displayLocation || 'Location not set'}
              color="bg-gray-50 text-gray-600"
            />
            {connectedAddress && (
              <Badge
                icon={<Wallet className="w-3 h-3" />}
                label={`${shortenAddress(connectedAddress)} • ${networkDisplayName(connectedNetwork)}`}
                color="bg-emerald-50 text-emerald-700"
              />
            )}
            {activeProfile.megaFolderUrl && isMegaUrl(activeProfile.megaFolderUrl) && (
              <a
                href={activeProfile.megaFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold tracking-wide bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors"
              >
                <Cloud className="w-3 h-3" />
                <span>MEGA Cloud Folder</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {displayInterests.length > 0 && (
            <div className="flex flex-wrap justify-center md:justify-start gap-1.5 pt-1">
              {displayInterests.map((interest) => (
                <span
                  key={interest}
                  className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-[11px] font-bold"
                >
                  #{interest}
                </span>
              ))}
            </div>
          )}

          {isOwnProfile && (
            <div className="flex flex-wrap justify-center md:justify-start gap-2 pt-2">
              <button
                onClick={openWalletModal}
                className={cn(
                  'px-4 py-2 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-1.5',
                  wallet
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-gray-900 border-gray-900 text-white hover:bg-black'
                )}
              >
                <Wallet className="w-3.5 h-3.5" />
                {wallet ? `Wallet: ${shortenAddress(wallet.address)}` : 'Connect Wallet'}
              </button>
              <button
                onClick={() => setShowEditPanel((v) => !v)}
                className="px-4 py-2 rounded-xl text-xs font-bold border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors inline-flex items-center gap-1.5"
              >
                <Settings2 className="w-3.5 h-3.5" />
                {showEditPanel ? 'Hide Details' : 'Edit Profile'}
              </button>
            </div>
          )}
        </div>
      </header>

      {statusMessage && (
        <div
          className={cn(
            'px-5 py-4 rounded-2xl text-sm font-medium flex items-center justify-between border',
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          )}
        >
          <span>{statusMessage.text}</span>
          <button onClick={() => setStatusMessage(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Collapsible Edit Profile Form */}
      <AnimatePresence>
        {isOwnProfile && showEditPanel && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden space-y-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Section title="Personal Information" icon={<User className="w-5 h-5" />}>
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-4">
                    <InputGroup label="Your Age">
                      <input
                        type="number"
                        value={age}
                        onChange={(e) => setAge(Number(e.target.value))}
                        className="w-full p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </InputGroup>
                    <InputGroup label="Gender">
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="other">Other</option>
                      </select>
                    </InputGroup>
                  </div>

                  <InputGroup label="Location">
                    <div className="relative">
                      <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                      <input
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="City, Country"
                        className="w-full pl-12 p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </InputGroup>

                  <InputGroup label="Biography">
                    <textarea
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Tell the community about yourself..."
                      className="w-full p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500 min-h-[120px] resize-none"
                    />
                  </InputGroup>
                </div>
              </Section>

              <Section title="My Interests & Hobbies" icon={<Hash className="w-5 h-5" />}>
                <div className="space-y-4">
                  <div className="flex gap-2">
                    <input
                      value={newInterest}
                      onChange={(e) => setNewInterest(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addInterest()}
                      placeholder="Hiking, Cooking, Tech..."
                      className="flex-1 p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      onClick={addInterest}
                      className="p-4 bg-indigo-600 text-white rounded-2xl hover:bg-indigo-700 transition-colors"
                    >
                      <Plus className="w-6 h-6" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <AnimatePresence>
                      {interests.map((interest) => (
                        <motion.span
                          key={interest}
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={{ scale: 0.8, opacity: 0 }}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 rounded-full text-sm font-bold"
                        >
                          {interest}
                          <button onClick={() => removeInterest(interest)}>
                            <X className="w-3 h-3 hover:text-indigo-800" />
                          </button>
                        </motion.span>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              </Section>
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              className="w-full py-4 bg-gray-900 text-white rounded-3xl font-black text-sm flex items-center justify-center gap-2 shadow-lg hover:bg-black transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Changes...' : 'Save Profile Details'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {isOwnProfile && <MegaCloudCard showFolderInput />}

      {/* Stories, Pictures, Text Stories & Videos Feed */}
      <ProfileContentSection
        profileUid={activeProfile.uid}
        profileName={activeProfile.displayName}
        profilePhotoURL={activeProfile.photoURL}
        isOwnProfile={isOwnProfile}
        currentUserId={user?.uid}
      />

    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="bg-white p-8 rounded-[40px] shadow-sm border border-gray-100 space-y-6">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-2xl">{icon}</div>
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
      </div>
      {children}
    </div>
  );
}

function InputGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <label className="text-xs font-black uppercase tracking-widest text-gray-400 ml-1">{label}</label>
      {children}
    </div>
  );
}

function Badge({ label, icon, color }: { label: string; icon?: ReactNode; color: string }) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold tracking-wide',
        color
      )}
    >
      {icon}
      <span>{label}</span>
    </div>
  );
}
