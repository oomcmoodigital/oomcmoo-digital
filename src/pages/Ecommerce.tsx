import { useState, useEffect, type ChangeEvent } from 'react';
import {
  db,
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy,
  limit,
  buildFirestoreErrorInfo,
  OperationType,
} from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { motion } from 'motion/react';
import {
  Plus,
  Image as ImageIcon,
  MessageCircle,
  AlertCircle,
  CheckCircle2,
  X,
  Upload,
  Link2,
  Cloud,
  ExternalLink,
  Pencil,
  Trash2,
  Flag,
  ShieldAlert,
} from 'lucide-react';
import { reportClientSecurityEvent } from '../services/gemini';
import { Link, useNavigate } from 'react-router-dom';
import {
  compressImageToDataUrl,
  isSafeHttpUrl,
  isSafeRasterDataUrl,
  parseMegaUrl,
  MEGA_REGISTER_URL,
} from '../lib/media';
import { screenListingContent, REPORT_REASONS, type ReportReasonOption } from '../lib/moderation';
import { MegaCloudCard } from '../components/MegaCloudCard';

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  images: string[];
  sellerId: string;
}

export default function Ecommerce() {
  const { user, profile, signIn } = useAuth();
  const navigate = useNavigate();
  const isSuspended = profile?.suspended === true;
  const [products, setProducts] = useState<Product[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create / edit product form
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Report listing modal
  const [reportingProduct, setReportingProduct] = useState<Product | null>(null);
  const [reportReason, setReportReason] = useState<ReportReasonOption['value']>('illegal_item');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const fetchProducts = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const q = query(collection(db, 'products'), orderBy('createdAt', 'desc'), limit(50));
      const querySnapshot = await getDocs(q);
      setProducts(querySnapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Product)));
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'products');
      console.error('Firestore Error:', JSON.stringify(info));
      setErrorMsg('Could not load marketplace listings right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleUploadImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select an image file (JPG, PNG, or WebP). For videos or large galleries, link a MEGA Cloud folder.');
      return;
    }
    setUploadingImage(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageUrl(compressed);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Failed to process selected photo.');
    } finally {
      setUploadingImage(false);
    }
  };

  const resetForm = () => {
    setName('');
    setDescription('');
    setPrice('');
    setImageUrl('');
    setTermsAccepted(false);
    setFormError(null);
    setEditingProduct(null);
  };

  const openCreateModal = async () => {
    if (!user) {
      await signIn();
      return;
    }
    if (isSuspended) {
      setErrorMsg('Your account is currently suspended and cannot publish listings.');
      return;
    }
    resetForm();
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowAdd(true);
  };

  const openEditModal = (product: Product) => {
    if (!user || user.uid !== product.sellerId) return;
    if (isSuspended) {
      setErrorMsg('Your account is currently suspended and cannot edit listings.');
      return;
    }
    setEditingProduct(product);
    setName(product.name || '');
    setDescription(product.description || '');
    setPrice(String(product.price ?? ''));
    setImageUrl(product.images?.[0] || '');
    setTermsAccepted(true);
    setFormError(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    setShowAdd(true);
  };

  const closeFormModal = () => {
    if (submitting) return;
    setShowAdd(false);
    resetForm();
  };

  const handleSaveProduct = async () => {
    if (!user) {
      await signIn();
      return;
    }
    if (isSuspended) {
      setFormError('Your account is currently suspended and cannot publish or edit listings.');
      return;
    }
    const cleanName = name.trim().slice(0, 200);
    const cleanDescription = description.trim().slice(0, 2000);
    if (!cleanName || !price) return;

    if (!editingProduct && !termsAccepted) {
      setFormError('Please confirm that your item complies with our Terms & Prohibited Items Policy.');
      return;
    }

    const trimmedImg = imageUrl.trim();
    if (trimmedImg && !isSafeRasterDataUrl(trimmedImg) && !isSafeHttpUrl(trimmedImg)) {
      setFormError('Image URL must start with https:// (or upload a JPG, PNG, or WebP photo).');
      reportClientSecurityEvent('blocked_unsafe_url', 'Blocked unsafe Marketplace product image URL');
      return;
    }
    if (trimmedImg.length > 450000) {
      setFormError('Selected image is too large. Please upload a smaller photo or paste an external / MEGA link.');
      reportClientSecurityEvent('oversized_upload_blocked', 'Blocked oversized Marketplace image payload');
      return;
    }
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice < 0 || numericPrice > 10000000) {
      setFormError('Enter a valid price between $0 and $10,000,000.');
      return;
    }

    // Pre-publish prohibited-items screening
    const screen = screenListingContent(cleanName, cleanDescription, trimmedImg.startsWith('data:') ? '' : trimmedImg);
    if (screen.decision === 'block') {
      setFormError(`Listing blocked: ${screen.reasons.join(' ')}`);
      reportClientSecurityEvent(
        'prohibited_listing_blocked',
        `Blocked listing matching: ${screen.matchedTerms.join(', ')}`
      );
      return;
    }
    if (screen.decision === 'flag') {
      setFormError(`Review required before publishing: ${screen.reasons.join(' ')}`);
      return;
    }

    const nextImages = [trimmedImg || 'https://picsum.photos/seed/product/400/400'];

    setSubmitting(true);
    setFormError(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (editingProduct) {
        if (editingProduct.sellerId !== user.uid) {
          setFormError('You can only edit your own listings.');
          return;
        }
        await updateDoc(doc(db, 'products', editingProduct.id), {
          name: cleanName,
          description: cleanDescription,
          price: numericPrice,
          images: nextImages,
          updatedAt: serverTimestamp(),
        });
        setProducts((prev) =>
          prev.map((p) =>
            p.id === editingProduct.id
              ? { ...p, name: cleanName, description: cleanDescription, price: numericPrice, images: nextImages }
              : p
          )
        );
        setShowAdd(false);
        resetForm();
        setSuccessMsg('Listing updated.');
      } else {
        const docRef = await addDoc(collection(db, 'products'), {
          name: cleanName,
          description: cleanDescription,
          price: numericPrice,
          images: nextImages,
          sellerId: user.uid,
          termsAcceptedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
        setProducts((prev) => [
          {
            id: docRef.id,
            name: cleanName,
            description: cleanDescription,
            price: numericPrice,
            images: nextImages,
            sellerId: user.uid,
          },
          ...prev,
        ]);
        setShowAdd(false);
        resetForm();
        setSuccessMsg('Listing published.');
      }
    } catch (error) {
      const info = buildFirestoreErrorInfo(
        error,
        editingProduct ? OperationType.UPDATE : OperationType.CREATE,
        editingProduct ? `products/${editingProduct.id}` : 'products'
      );
      console.error('Firestore Error:', JSON.stringify(info));
      setFormError(editingProduct ? 'Failed to update listing. Please try again.' : 'Failed to post product listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const openReportModal = async (product: Product) => {
    if (!user) {
      await signIn();
      return;
    }
    setReportingProduct(product);
    setReportReason('illegal_item');
    setReportDetails('');
    setReportError(null);
  };

  const handleSubmitReport = async () => {
    if (!user || !reportingProduct) return;
    if (isSuspended) {
      setReportError('Your account is currently suspended.');
      return;
    }
    setReportSubmitting(true);
    setReportError(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const payload: Record<string, unknown> = {
        reporterId: user.uid,
        productId: reportingProduct.id,
        productName: reportingProduct.name.slice(0, 200),
        sellerId: reportingProduct.sellerId,
        reason: reportReason,
        status: 'open',
        createdAt: serverTimestamp(),
      };
      const cleanDetails = reportDetails.trim().slice(0, 1000);
      if (cleanDetails) {
        payload.details = cleanDetails;
      }
      await addDoc(collection(db, 'reports'), payload);
      reportClientSecurityEvent(
        'listing_reported',
        `Listing reported (${reportReason}): ${reportingProduct.name.slice(0, 80)}`
      );
      setReportingProduct(null);
      setReportDetails('');
      setSuccessMsg('Thank you—your report has been sent to our moderation team.');
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.CREATE, 'reports');
      console.error('Firestore Error:', JSON.stringify(info));
      setReportError('Could not submit your report right now. Please try again or email oomcmoo@gmail.com.');
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingProduct || !user) return;
    if (deletingProduct.sellerId !== user.uid) {
      setErrorMsg('You can only delete your own listings.');
      setDeletingProduct(null);
      return;
    }

    setDeleting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deleteDoc(doc(db, 'products', deletingProduct.id));
      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      setDeletingProduct(null);
      setSuccessMsg('Listing deleted.');
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.DELETE, `products/${deletingProduct.id}`);
      console.error('Firestore Error:', JSON.stringify(info));
      setErrorMsg('Failed to delete listing. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const handleContactSeller = async (product: Product) => {
    if (!user) {
      await signIn();
      return;
    }
    if (product.sellerId === user.uid) {
      navigate('/chat');
      return;
    }
    try {
      const convRef = await addDoc(collection(db, 'conversations'), {
        participants: [user.uid, product.sellerId],
        type: 'ecommerce',
        accessMode: 'invite',
        productId: product.id,
        name: product.name,
        isGroup: false,
        createdBy: user.uid,
        lastMessage: `Inquiry about ${product.name}`,
        updatedAt: serverTimestamp(),
      });
      navigate(`/chat/${convRef.id}`);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.CREATE, 'conversations');
      console.error('Firestore Error:', JSON.stringify(info));
      setErrorMsg('Could not start chat with seller.');
    }
  };

  return (
    <div className="p-6 space-y-8">
      <header className="flex justify-between items-center">
        <div className="space-y-1">
          <h1 className="baseball-title text-4xl md:text-5xl">Marketplace</h1>
          <p className="text-gray-500">Unique finds from our community</p>
        </div>
        <button
          onClick={openCreateModal}
          disabled={isSuspended}
          aria-label="List a product"
          className="p-3 bg-indigo-600 text-white rounded-2xl shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus className="w-6 h-6" />
        </button>
      </header>

      {isSuspended && (
        <div className="px-4 py-3.5 bg-red-50 border border-red-200 text-red-800 rounded-2xl flex items-start gap-2.5 text-sm">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold">Account Suspended</p>
            <p className="text-xs text-red-700">
              {profile?.suspendedReason ||
                'Your account has been suspended for a policy violation. You cannot publish or edit listings.'}{' '}
              Contact{' '}
              <a href="mailto:oomcmoo@gmail.com" className="underline font-semibold">
                oomcmoo@gmail.com
              </a>{' '}
              to appeal.
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl flex items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-2xl flex items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <MegaCloudCard compact />

      {showAdd && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-6"
          onClick={closeFormModal}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[32px] w-full max-w-lg p-8 space-y-6 overflow-y-auto max-h-[90vh]"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold">{editingProduct ? 'Edit Listing' : 'List a Product'}</h2>
              <button
                type="button"
                onClick={closeFormModal}
                aria-label="Close modal"
                className="text-gray-400 hover:text-gray-600"
              >
                <Plus className="w-6 h-6 rotate-45" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Product Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Vintage Camera"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Price ($)</label>
                <input
                  type="number"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="0.00"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-indigo-500 min-h-[100px]"
                  placeholder="Tell us about it..."
                />
              </div>

              <div className="space-y-3">
                <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Product Image</label>

                <div className="flex flex-wrap gap-2">
                  <label className="w-full py-3 px-4 bg-sky-50 text-sky-700 border border-sky-200/70 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 hover:bg-sky-100 transition-colors cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingImage ? 'Compressing...' : 'Upload Product Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleUploadImage}
                      disabled={uploadingImage}
                    />
                  </label>
                </div>

                <div className="relative">
                  <Link2 className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={imageUrl.startsWith('data:') ? '' : imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder={
                      imageUrl.startsWith('data:')
                        ? 'Uploaded photo ready (paste URL to replace)'
                        : 'Or paste image URL or mega.nz link...'
                    }
                    className="w-full pl-10 pr-4 py-3 bg-gray-50 rounded-2xl border-none text-sm focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="h-40 bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200 flex items-center justify-center overflow-hidden relative">
                  {imageUrl ? (
                    parseMegaUrl(imageUrl) ? (
                      <div className="p-4 text-center space-y-1.5">
                        <Cloud className="w-8 h-8 text-rose-600 mx-auto" />
                        <p className="text-xs font-bold text-gray-800">MEGA Cloud link attached</p>
                        <p className="text-[11px] text-gray-500">
                          Buyers can open your encrypted MEGA media directly from the listing.
                        </p>
                      </div>
                    ) : (
                      <img src={imageUrl} alt="Preview" className="w-full h-full object-cover" />
                    )
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-gray-300">
                      <ImageIcon className="w-8 h-8" />
                      <span className="text-[11px] font-medium text-gray-400">No photo selected</span>
                    </div>
                  )}
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      aria-label="Remove product image"
                      className="absolute top-2 right-2 p-1.5 bg-black/70 text-white rounded-full hover:bg-black transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-gray-500 flex items-center gap-1.5 flex-wrap">
                  <Cloud className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>Need space for big galleries or product videos?</span>
                  <a
                    href={MEGA_REGISTER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-rose-600 hover:underline inline-flex items-center gap-0.5"
                  >
                    Get 20 GB free on MEGA
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
              </div>
            </div>

            {formError && (
              <div className="px-4 py-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-xs flex items-start gap-2 leading-relaxed">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{formError}</p>
                  <Link
                    to="/prohibited-items"
                    onClick={closeFormModal}
                    className="font-bold underline hover:text-red-900 inline-block"
                  >
                    Read Prohibited Items Policy
                  </Link>
                </div>
              </div>
            )}

            {!editingProduct && (
              <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80 text-xs text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(e) => {
                    setTermsAccepted(e.target.checked);
                    if (e.target.checked && formError?.includes('Terms')) setFormError(null);
                  }}
                  className="mt-0.5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="leading-relaxed">
                  I agree to the{' '}
                  <Link to="/terms" onClick={closeFormModal} className="font-bold text-indigo-600 hover:underline">
                    Terms & Conditions
                  </Link>{' '}
                  and{' '}
                  <Link
                    to="/prohibited-items"
                    onClick={closeFormModal}
                    className="font-bold text-indigo-600 hover:underline"
                  >
                    Prohibited Items Policy
                  </Link>
                  , and confirm this item is legal to sell.
                </span>
              </label>
            )}

            <button
              onClick={handleSaveProduct}
              disabled={
                submitting ||
                uploadingImage ||
                !name.trim() ||
                !price ||
                (!editingProduct && !termsAccepted)
              }
              className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-indigo-700 transition-colors disabled:opacity-50"
            >
              {submitting
                ? editingProduct
                  ? 'Saving...'
                  : 'Posting...'
                : editingProduct
                  ? 'Save Changes'
                  : 'Post Listing'}
            </button>
          </motion.div>
        </div>
      )}

      {reportingProduct && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-6"
          onClick={() => !reportSubmitting && setReportingProduct(null)}
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[32px] w-full max-w-md p-8 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex justify-between items-start gap-3">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                  <Flag className="w-5 h-5 text-red-600" />
                  Report Listing
                </h2>
                <p className="text-xs text-gray-500">
                  Flag <span className="font-semibold text-gray-800">{reportingProduct.name}</span> for moderator review.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportingProduct(null)}
                disabled={reportSubmitting}
                aria-label="Close report modal"
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs">
                {reportError}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-gray-400">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as ReportReasonOption['value'])}
                className="w-full p-3.5 bg-gray-50 rounded-2xl border-none text-sm focus:ring-2 focus:ring-red-500"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-gray-500">
                {REPORT_REASONS.find((r) => r.value === reportReason)?.description}
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-gray-400">
                Additional Details (optional)
              </label>
              <textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Explain why this listing violates our policies..."
                className="w-full p-3.5 bg-gray-50 rounded-2xl border-none text-sm focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setReportingProduct(null)}
                disabled={reportSubmitting}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-2xl font-bold text-sm hover:bg-gray-200 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitReport}
                disabled={reportSubmitting}
                className="flex-1 py-3 bg-red-600 text-white rounded-2xl font-bold text-sm hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {reportSubmitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {deletingProduct && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-6"
          onClick={() => !deleting && setDeletingProduct(null)}
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[32px] w-full max-w-md p-8 space-y-6"
          >
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-gray-900">Delete listing?</h2>
              <p className="text-sm text-gray-500">
                <span className="font-semibold text-gray-800">{deletingProduct.name}</span> will be permanently removed
                from the Marketplace.
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setDeletingProduct(null)}
                disabled={deleting}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-2xl font-bold text-sm hover:bg-gray-200 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="flex-1 py-3 bg-red-600 text-white rounded-2xl font-bold text-sm hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {loading ? (
        <div className="min-h-[40vh] flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Loading Marketplace...</p>
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white rounded-[32px] p-12 text-center border border-gray-100 space-y-3">
          <p className="font-bold text-gray-900">No products listed yet</p>
          <p className="text-sm text-gray-500">Be the first to list an item in the marketplace.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {products.map((product) => {
            const isCreator = Boolean(user && user.uid === product.sellerId);
            return (
              <motion.div
                key={product.id}
                whileHover={{ y: -5 }}
                className="bg-white rounded-[32px] overflow-hidden shadow-sm border border-gray-100 group"
              >
                <div className="aspect-square overflow-hidden relative bg-gray-50">
                  {(() => {
                    const primaryMedia = product.images?.[0] || '';
                    const megaInfo = parseMegaUrl(primaryMedia);
                    if (megaInfo) {
                      return (
                        <a
                          href={megaInfo.openUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-rose-50 via-white to-orange-50 hover:from-rose-100 transition-colors gap-2"
                        >
                          <div className="p-3.5 rounded-2xl bg-rose-600 text-white shadow-md">
                            <Cloud className="w-7 h-7" />
                          </div>
                          <span className="text-sm font-black text-gray-900">View Media on MEGA</span>
                          <span className="text-[11px] text-gray-500 inline-flex items-center gap-1">
                            Open encrypted {megaInfo.kind === 'folder' ? 'folder' : 'file'}
                            <ExternalLink className="w-3 h-3" />
                          </span>
                        </a>
                      );
                    }
                    return (
                      <img
                        src={primaryMedia || 'https://picsum.photos/seed/product/400/400'}
                        alt={product.name}
                        className="w-full h-full object-cover transition-transform group-hover:scale-105"
                      />
                    );
                  })()}
                  {isCreator && (
                    <div className="absolute top-4 left-4 px-2.5 py-1 bg-indigo-600/90 backdrop-blur text-white rounded-full font-bold text-[11px] shadow-sm">
                      Your listing
                    </div>
                  )}
                  <div className="absolute top-4 right-4 px-3 py-1.5 bg-white/90 backdrop-blur rounded-full font-bold text-sm shadow-sm">
                    ${product.price}
                  </div>
                </div>
                <div className="p-6 space-y-2">
                  <h3 className="text-lg font-bold text-gray-900">{product.name}</h3>
                  <p className="text-sm text-gray-500 line-clamp-2">{product.description}</p>
                  {isCreator ? (
                    <div className="flex gap-2 mt-4">
                      <button
                        type="button"
                        onClick={() => openEditModal(product)}
                        className="flex-1 py-3 bg-indigo-50 text-indigo-700 rounded-xl font-bold text-sm flex items-center justify-center gap-2 hover:bg-indigo-100 transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingProduct(product)}
                        className="flex-1 py-3 bg-red-50 text-red-600 rounded-xl font-bold text-sm flex items-center justify-center gap-2 hover:bg-red-100 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2 mt-4">
                      <button
                        onClick={() => handleContactSeller(product)}
                        className="flex-1 py-3 bg-gray-50 text-gray-900 rounded-xl font-bold text-sm flex items-center justify-center gap-2 hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Contact Seller
                      </button>
                      <button
                        type="button"
                        onClick={() => openReportModal(product)}
                        aria-label={`Report ${product.name}`}
                        title="Report listing"
                        className="px-3.5 py-3 bg-gray-50 text-gray-400 rounded-xl hover:bg-red-50 hover:text-red-600 transition-colors"
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
