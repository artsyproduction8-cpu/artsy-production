'use client';

import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Navbar from '../components/marketing/Navbar';
import Footer from '../components/marketing/Footer';
import { useAuth } from '@/lib/auth';

import {
  loadPricingMatrix,
  getBookCategories,
  getBookSubCategories,
  DEFAULT_PRICING_MATRIX,
  DEFAULT_CAMERA_ANGLES,
  DEFAULT_DELIVERY_SLAS,
  CameraAngleRule,
  DeliverySlaRule,
  loadCameraAngleRules,
  loadDeliverySlaRules,
  ServiceCategory,
  getBundleUnits,
  getScaledCameraAngleCost,
  getAvailableSlaOptionsForProduct
} from '@/lib/pricing/catalog-matrix';

function generateBookingOrderId(): string {
  return 'ARTSY-' + Math.floor(100000 + Math.random() * 900000);
}

function resolveCategoryFromQuery(serviceQuery: string, subDict: Record<string, any[]>): string {
  const s = (serviceQuery || '').toLowerCase();
  if (s === 'ugc' || s === 'brand_ugc' || s === 'product' || s === 'store_product' || s === 'brand') return 'brand';
  if (s === 'corporate_event' || s === 'corporate') return 'corporate';
  if (s === 'personal_event' || s === 'personal') return 'personal';
  if (s === 'wedding') return 'wedding';
  if (s in subDict) return s;
  return 'wedding';
}

export default function BookClient() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [matrix, setMatrix] = useState<ServiceCategory[]>(DEFAULT_PRICING_MATRIX);
  const [cameraAngles, setCameraAngles] = useState<CameraAngleRule[]>(DEFAULT_CAMERA_ANGLES);
  const [deliverySlas, setDeliverySlas] = useState<DeliverySlaRule[]>(DEFAULT_DELIVERY_SLAS);

  useEffect(() => {
    const sync = () => {
      const live = loadPricingMatrix();
      setMatrix(live);
      setCameraAngles(loadCameraAngleRules());
      setDeliverySlas(loadDeliverySlaRules());
    };
    sync();
    window.addEventListener('artsy_pricing_updated', sync);
    window.addEventListener('artsy_catalog_deployed', sync);
    window.addEventListener('artsy_angles_updated', sync);
    window.addEventListener('artsy_slas_updated', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('artsy_pricing_updated', sync);
      window.removeEventListener('artsy_catalog_deployed', sync);
      window.removeEventListener('artsy_angles_updated', sync);
      window.removeEventListener('artsy_slas_updated', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const categoriesList = useMemo(() => getBookCategories(matrix), [matrix]);
  const subCategoriesDict = useMemo(() => getBookSubCategories(matrix), [matrix]);

  // Track searchParams string to prevent clobbering user manual selections on re-renders
  const lastSearchStringRef = useRef<string>(searchParams.toString());

  const queryService = (searchParams.get('service') || searchParams.get('category') || 'wedding').toLowerCase();
  const resolvedCategory = resolveCategoryFromQuery(queryService, subCategoriesDict);

  const [category, setCategory] = useState<string>(resolvedCategory);

  const querySub = searchParams.get('sub') || '';
  const currentSubs = subCategoriesDict[resolvedCategory] || subCategoriesDict['wedding'] || Object.values(subCategoriesDict)[0] || [];
  const initialSub = currentSubs.find((s: any) => s.id === querySub || s.id.toLowerCase() === querySub.toLowerCase()) || currentSubs[0] || { id: 'default', label: 'Standard', base: 3000, duration: 'Standard' };

  const [selectedSubId, setSelectedSubId] = useState<string>(initialSub.id);
  const [angles, setAngles] = useState<string>('single');
  const [turnaround, setTurnaround] = useState<string>('standard');
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [additionalUrls, setAdditionalUrls] = useState<string[]>([]);
  const [hasRawFootage, setHasRawFootage] = useState<boolean>(false);
  const [rawFootageUrl, setRawFootageUrl] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [mobile, setMobile] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  // Referral attribution (?ref=partner) & non-checkout quote lead capture state
  const [referralCode, setReferralCode] = useState<string>('');
  const [showQuoteForm, setShowQuoteForm] = useState<boolean>(false);
  const [quoteName, setQuoteName] = useState<string>('');
  const [quoteEmail, setQuoteEmail] = useState<string>('');
  const [quotePhone, setQuotePhone] = useState<string>('');
  const [quoteWhatsappOptIn, setQuoteWhatsappOptIn] = useState<boolean>(true);
  const [quoteStatus, setQuoteStatus] = useState<{ type: 'idle' | 'submitting' | 'success' | 'error'; message?: string }>({ type: 'idle' });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refParam = searchParams.get('ref')?.trim();
    if (refParam) {
      const cleanRef = refParam.slice(0, 60);
      setReferralCode(cleanRef);
      localStorage.setItem('artsy_referral_code', cleanRef);
      sessionStorage.setItem('artsy_referral_code', cleanRef);
    } else {
      const storedRef = sessionStorage.getItem('artsy_referral_code') || localStorage.getItem('artsy_referral_code') || '';
      if (storedRef) setReferralCode(storedRef);
    }
  }, [searchParams]);

  useEffect(() => {
    if (user?.phone && !mobile) {
      setMobile(user.phone.replace(/\D/g, '').slice(-10));
    }
    if (user) {
      if (user.full_name && !quoteName) setQuoteName(user.full_name);
      if (user.email && !quoteEmail) setQuoteEmail(user.email);
      if (user.phone && !quotePhone) setQuotePhone(user.phone.replace(/\D/g, '').slice(-10));
    }
  }, [user]);

  const handleAddAdditionalUrl = () => {
    setAdditionalUrls((prev) => [...prev, '']);
  };

  const handleUpdateAdditionalUrl = (index: number, val: string) => {
    setAdditionalUrls((prev) => {
      const updated = [...prev];
      updated[index] = val;
      return updated;
    });
  };

  const handleRemoveAdditionalUrl = (index: number) => {
    setAdditionalUrls((prev) => prev.filter((_, i) => i !== index));
  };

  // Preferred Creator Request State
  const [preferredCreatorId, setPreferredCreatorId] = useState<string>(
    searchParams.get('preferredCreator') || searchParams.get('preferred_creator_id') || ''
  );
  const [preferredCreatorName, setPreferredCreatorName] = useState<string>(
    searchParams.get('creatorName') || ''
  );

  useEffect(() => {
    const creatorId = searchParams.get('preferredCreator') || searchParams.get('preferred_creator_id');
    const nameParam = searchParams.get('creatorName');
    if (creatorId) {
      setPreferredCreatorId(creatorId);
      if (nameParam) {
        setPreferredCreatorName(decodeURIComponent(nameParam));
      } else {
        fetch(`/api/creators/${creatorId}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.success && data.creator?.public_display_name) {
              setPreferredCreatorName(data.creator.public_display_name);
            }
          })
          .catch(() => {});
      }
    }
  }, [searchParams]);

  // Sync state ONLY when searchParams genuinely change from external navigation
  useEffect(() => {
    const currentSearch = searchParams.toString();
    if (lastSearchStringRef.current === currentSearch) {
      return;
    }
    lastSearchStringRef.current = currentSearch;

    const sService = searchParams.get('service') || searchParams.get('category') || '';
    const sSub = searchParams.get('sub') || '';

    if (!sService && !sSub) return;

    if (sService) {
      const newCat = resolveCategoryFromQuery(sService, subCategoriesDict);
      setCategory(newCat);
      const subs = subCategoriesDict[newCat] || subCategoriesDict['wedding'] || Object.values(subCategoriesDict)[0] || [];
      if (sSub) {
        const found = subs.find((s: any) => s.id === sSub || s.id.toLowerCase() === sSub.toLowerCase());
        if (found) {
          setSelectedSubId(found.id);
        } else if (subs[0]) {
          setSelectedSubId(subs[0].id);
        }
      } else if (subs[0]) {
        setSelectedSubId(subs[0].id);
      }
      if (newCat === 'wedding' && turnaround === 'rush') {
        setTurnaround('priority');
      }
    } else if (sSub) {
      for (const [catKey, subs] of Object.entries(subCategoriesDict)) {
        const found = (subs as any[]).find((s: any) => s.id === sSub || s.id.toLowerCase() === sSub.toLowerCase());
        if (found) {
          setCategory(catKey);
          setSelectedSubId(found.id);
          if (catKey === 'wedding' && turnaround === 'rush') {
            setTurnaround('priority');
          }
          break;
        }
      }
    }
  }, [searchParams, subCategoriesDict, turnaround]);

  // User category change handler: sets category, first subcategory, and updates browser URL query parameters
  const handleCategoryChange = (newCat: string) => {
    setCategory(newCat);
    const subs = subCategoriesDict[newCat] || [];
    if (subs.length > 0) {
      setSelectedSubId(subs[0].id);
    }
    if (newCat === 'wedding' && turnaround === 'rush') {
      setTurnaround('priority');
    }
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('service');
        url.searchParams.delete('sub');
        url.searchParams.delete('basePrice');
        url.searchParams.delete('subName');
        url.searchParams.set('category', newCat);
        window.history.replaceState(null, '', url.toString());
        lastSearchStringRef.current = url.searchParams.toString();
      } catch (err) {
        console.warn('URL update error:', err);
      }
    }
  };

  // User sub-category change handler
  const handleSubChange = (newSubId: string) => {
    setSelectedSubId(newSubId);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('sub', newSubId);
        window.history.replaceState(null, '', url.toString());
        lastSearchStringRef.current = url.searchParams.toString();
      } catch (err) {
        console.warn('URL update error:', err);
      }
    }
  };

  // Selected sub-category details & bundle unit multiplier
  const activeSubs = subCategoriesDict[category] || subCategoriesDict['wedding'] || Object.values(subCategoriesDict)[0] || [];
  const activeSub = activeSubs.find((s: any) => s.id === selectedSubId) || activeSubs[0] || { id: 'default', label: 'Standard', base: 3000, duration: 'Standard', bundleUnits: 1 };
  const baseServiceCost = activeSub.base || 3000;
  const bundleUnits = getBundleUnits(activeSub);

  // Filter and scale available SLAs canonically based on category, product, and bundle units
  const availableSlas = useMemo(() => {
    return getAvailableSlaOptionsForProduct(category, activeSub, deliverySlas);
  }, [deliverySlas, category, activeSub]);

  // Keep turnaround in sync when switching between products with different SLA options
  useEffect(() => {
    if (!availableSlas.some((s) => s.id === turnaround)) {
      setTurnaround(availableSlas[0]?.id || 'standard');
    }
  }, [availableSlas, turnaround]);

  // Add-ons computed dynamically from active pricing engine matrix scaled by bundleUnits
  const isWeddingPersonal = category === 'wedding' || category === 'personal';
  const selectedAngleRule = cameraAngles.find((a) => a.id === angles) || cameraAngles[0];
  const angleCost = getScaledCameraAngleCost(selectedAngleRule, isWeddingPersonal, bundleUnits);

  const selectedSlaRule = availableSlas.find((s) => s.id === turnaround) || availableSlas[0] || deliverySlas[0];
  const turnaroundCost = selectedSlaRule
    ? isWeddingPersonal
      ? selectedSlaRule.costWeddingPersonal
      : selectedSlaRule.costBrandCorporate
    : 0;

  const totalPayable = baseServiceCost + angleCost + turnaroundCost;

  const handleProceedToCheckout = () => {
    if (!audioUrl || !audioUrl.trim()) {
      alert('Please provide a Music Reference or Video Link (Mandatory)');
      document.getElementById('music-reference-input')?.focus();
      return;
    }
    setIsProcessing(true);
    const effectiveMobile = isAuthenticated && user ? (user.phone || mobile || '') : mobile;
    const bookingPayload = {
      bookingData: {
        service: category,
        serviceKey: category,
        serviceId: activeSub.id,
        serviceName: `${categoriesList.find((c) => c.key === category)?.title || category} — ${activeSub.label}`,
        subCategoryId: activeSub.id,
        subCategory: activeSub.id,
        duration: activeSub.duration,
        cameraAngle: angles,
        angles,
        turnaround,
        turnaroundDays: selectedSlaRule.turnaroundDays,
        turnaroundLabel: selectedSlaRule.label,
        isRush: turnaround === 'rush' || turnaround === 'priority',
        audioUrl: audioUrl.trim(),
        additionalUrls: additionalUrls.map((u) => u.trim()).filter(Boolean),
        referenceUrls: [audioUrl.trim(), ...additionalUrls.map((u) => u.trim()).filter(Boolean)],
        hasRawFootage,
        rawFootageUrl: hasRawFootage ? rawFootageUrl.trim() : '',
        notes,
        mobile: effectiveMobile,
        clientId: isAuthenticated && user ? user.id : undefined,
        clientEmail: isAuthenticated && user ? user.email : undefined,
        clientName: isAuthenticated && user ? (user.full_name || 'Client') : undefined,
        preferredCreatorId,
        preferredCreatorName,
        referralCode: referralCode || undefined,
        requirements: {
          category,
          subCategory: activeSub.id,
          serviceId: activeSub.id,
          angles,
          turnaround,
          hasRawFootage,
          rawFootageUrl: hasRawFootage ? rawFootageUrl.trim() : '',
          musicReferenceUrl: audioUrl.trim(),
          notes,
        },
        priceBreakdown: {
          baseCost: baseServiceCost,
          angleCost,
          turnaroundCost,
          grandTotal: totalPayable,
        },
      },
    };
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('artsy_active_booking', JSON.stringify(bookingPayload));
      localStorage.setItem('artsy_active_booking', JSON.stringify(bookingPayload));
    }
    setIsProcessing(false);
    if (!isAuthenticated) {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('artsy_redirect', '/book/checkout');
      }
      router.push('/auth/login?redirect=/book/checkout');
      return;
    }
    router.push('/book/checkout');
  };

  const handleSaveQuoteLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = quotePhone.replace(/\D/g, '');
    if (!quoteName.trim() || !quoteEmail.trim() || digits.length !== 10) {
      setQuoteStatus({
        type: 'error',
        message: 'Please enter your name, email, and 10-digit WhatsApp mobile number.',
      });
      return;
    }

    setQuoteStatus({ type: 'submitting' });
    try {
      const serviceName = `${categoriesList.find((c) => c.key === category)?.title || category} — ${activeSub.label}`;
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: quoteName.trim(),
          email: quoteEmail.trim(),
          phone: `+91${digits}`,
          category,
          source: 'book_quote',
          whatsappOptIn: quoteWhatsappOptIn,
          referralCode: referralCode || undefined,
          message: notes.trim() || undefined,
          quoteSummary: {
            serviceName,
            subCategory: activeSub.id,
            angles,
            angleLabel: selectedAngleRule?.label || angles,
            turnaround,
            turnaroundLabel: selectedSlaRule?.label || turnaround,
            totalPayable,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuoteStatus({ type: 'error', message: data.error || 'Could not save quote. Please try again.' });
        return;
      }
      setQuoteStatus({
        type: 'success',
        message: data.message || 'Quote saved! Check your email for the breakdown.',
      });
    } catch {
      setQuoteStatus({ type: 'error', message: 'Network error while saving quote.' });
    }
  };

  return (
    <main className="w-full max-w-full pt-16 bg-[#F5F5F7] min-h-screen">
      <div className="flex flex-col w-full max-w-full">
        
        {/* Editorial Subheader Strip */}
        <section className="w-full bg-white border-b border-[#E5E5E7] px-6 sm:px-8 py-4">
          <div className="max-w-[1200px] mx-auto flex items-center justify-end">
            {/* Step Indicators */}
            <div className="flex items-center gap-2 text-xs">
              <span className="px-3 py-1 rounded-full bg-[#1D1D1F] text-white font-medium">
                Category &amp; Format
              </span>
              <span className="text-[#86868B]">→</span>
              <span className="px-3 py-1 rounded-full bg-[#3B82F6] text-white font-medium">
                Specifications
              </span>
              <span className="text-[#86868B]">→</span>
              <span className="px-3 py-1 rounded-full bg-[#F5F5F7] text-[#86868B] font-medium border border-[#E5E5E7]">
                Checkout
              </span>
            </div>
          </div>
        </section>

        {/* Main Grid Content */}
        <section className="w-full px-6 sm:px-8 py-10 sm:py-14">
          <div className="max-w-[1200px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* LEFT COLUMN: Configuration Wizard (7 Cols) */}
            <div className="lg:col-span-7 flex flex-col gap-8">
              
              {/* Top Banner Card */}
              <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.04)] border border-[#E5E5E7]">
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-[#1D1D1F]">
                  Configure parameters.
                </h1>
                <p className="mt-2 text-xs sm:text-sm text-[#86868B] leading-relaxed">
                  Select your exact category and sub-category format.
                </p>
              </div>

              {/* Stage 1A: Core Category Selection */}
              <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.04)] border border-[#E5E5E7]">
                <div className="mb-4 pb-3 border-b border-[#F5F5F7]">
                  <h2 className="text-sm font-bold tracking-tight text-[#1D1D1F]">
                    Select Creative Category
                  </h2>
                </div>
                
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {categoriesList.map((c) => (
                    <button
                      key={c.key}
                      onClick={() => handleCategoryChange(c.key)}
                      type="button"
                      className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                        category === c.key
                          ? 'bg-[#1D1D1F] text-white border-[#1D1D1F] shadow-sm'
                          : 'bg-white text-[#1D1D1F] border-[#E5E5E7] hover:border-[#3B82F6]'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-bold block">
                        {c.title}
                      </span>
                      <span className={`text-[11px] font-semibold block mt-1 ${category === c.key ? 'text-[#3B82F6]' : 'text-[#86868B]'}`}>
                        From {c.startingPrice}
                      </span>
                    </button>
                  ))}
                </div>

                {preferredCreatorId && (
                  <div className="mt-4 p-3.5 bg-blue-50/90 border border-blue-200 rounded-xl flex items-center gap-3 text-xs text-blue-900 shadow-2xs">
                    <span className="text-base shrink-0">🎬</span>
                    <div className="leading-snug">
                      You have requested <strong className="font-bold text-blue-950">{preferredCreatorName || 'a preferred specialist'}</strong> for this project. Artsy will confirm their availability.
                    </div>
                  </div>
                )}
              </div>

              {/* Stage 1B: Sub-Category Format Selection */}
              <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.04)] border border-[#E5E5E7]">
                <div className="mb-4 pb-3 border-b border-[#F5F5F7]">
                  <h2 className="text-sm font-bold tracking-tight text-[#1D1D1F]">
                    Choose Sub-Category Format &amp; Base Rate
                  </h2>
                </div>

                <div className="space-y-2.5">
                  {activeSubs.map((sub) => {
                    const isSelected = selectedSubId === sub.id;
                    return (
                      <div
                        key={sub.id}
                        onClick={() => handleSubChange(sub.id)}
                        className={`p-4 rounded-xl border cursor-pointer transition-all flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-[#3B82F6] bg-[#3B82F6]/5 shadow-xs ring-1 ring-[#3B82F6]'
                            : 'border-[#E5E5E7] hover:border-[#86868B]/40 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="sub_category"
                            checked={isSelected}
                            onChange={() => handleSubChange(sub.id)}
                            className="accent-[#3B82F6] w-4 h-4 cursor-pointer"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[#1D1D1F]">
                                {sub.label}
                              </span>
                              {sub.tag && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#3B82F6]/10 text-[#3B82F6]">
                                  {sub.tag}
                                </span>
                              )}
                            </div>
                            <span className="text-xs text-[#86868B] block mt-0.5">
                              Deliverable Duration: {sub.duration}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-base font-extrabold text-[#1D1D1F] block">
                            ₹{sub.base.toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] text-[#86868B] block">
                            Single Cam Base
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Stage 2: Camera Angles & Synchronization */}
              <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.04)] border border-[#E5E5E7]">
                <div className="mb-4 pb-3 border-b border-[#F5F5F7]">
                  <h2 className="text-sm font-bold tracking-tight text-[#1D1D1F]">
                    Camera Setup &amp; Ingestion Complexity
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {cameraAngles.map((a) => {
                    const isSelected = angles === a.id;
                    const unitCost = isWeddingPersonal ? a.costWeddingPersonal : a.costBrandCorporate;
                    const cost = getScaledCameraAngleCost(a, isWeddingPersonal, bundleUnits);
                    return (
                      <div
                        key={a.id}
                        onClick={() => setAngles(a.id)}
                        className={`p-4 rounded-xl border flex flex-col justify-between cursor-pointer transition-all ${
                          isSelected
                            ? 'border-[#3B82F6] bg-[#3B82F6]/5 shadow-xs ring-1 ring-[#3B82F6]'
                            : 'border-[#E5E5E7] hover:border-[#86868B]/40 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-bold text-[#1D1D1F] block">
                              {a.label}
                            </span>
                            <span className="text-[10px] text-[#86868B] block mt-0.5">
                              {a.camerasCount}
                            </span>
                          </div>
                          <input
                            type="radio"
                            name="angles"
                            checked={isSelected}
                            onChange={() => setAngles(a.id)}
                            className="accent-[#3B82F6] w-4 h-4 cursor-pointer mt-0.5"
                          />
                        </div>
                        <p className="text-[11px] text-[#86868B] mt-2">
                          {a.description}
                        </p>
                        <div className="mt-3 pt-2 border-t border-[#F5F5F7] text-xs font-semibold text-[#1D1D1F] flex items-baseline justify-between gap-1">
                          <span>{cost === 0 ? 'Included' : `+₹${cost.toLocaleString('en-IN')}`}</span>
                          {bundleUnits > 1 && cost > 0 && (
                            <span className="text-[10px] font-medium text-[#86868B]">
                              ₹{unitCost.toLocaleString('en-IN')} × {bundleUnits}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Stage 3: Turnaround SLA */}
              <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.04)] border border-[#E5E5E7]">
                <div className="mb-4 pb-3 border-b border-[#F5F5F7]">
                  <h2 className="text-sm font-bold tracking-tight text-[#1D1D1F]">
                    Turnaround SLA &amp; Dispatch Priority
                  </h2>
                </div>

                <div className={`grid grid-cols-1 ${availableSlas.length === 1 ? 'sm:grid-cols-1' : availableSlas.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-3`}>
                  {availableSlas.map((t) => {
                    const isSelected = turnaround === t.id;
                    const cost = isWeddingPersonal ? t.costWeddingPersonal : t.costBrandCorporate;
                    const unitSlaCost = bundleUnits > 1 ? Math.round(cost / bundleUnits) : cost;
                    return (
                      <div
                        key={t.id}
                        onClick={() => setTurnaround(t.id)}
                        className={`p-4 rounded-xl border flex flex-col justify-between cursor-pointer transition-all ${
                          isSelected
                            ? 'border-[#3B82F6] bg-[#3B82F6]/5 shadow-xs ring-1 ring-[#3B82F6]'
                            : 'border-[#E5E5E7] hover:border-[#86868B]/40 bg-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isSelected ? 'bg-[#3B82F6]/15 text-[#3B82F6]' : 'bg-[#F5F5F7] text-[#86868B]'
                            }`}>
                              {t.hours}h SLA
                            </span>
                            <input
                              type="radio"
                              name="turnaround_sla"
                              checked={isSelected}
                              onChange={() => setTurnaround(t.id)}
                              className="accent-[#3B82F6] w-4 h-4 cursor-pointer"
                            />
                          </div>
                          <span className="text-xs font-bold text-[#1D1D1F] block">
                            {t.label}
                          </span>
                          <span className="text-[11px] text-[#86868B] block mt-0.5">
                            {t.turnaroundDays}
                          </span>
                        </div>
                        <div className="mt-3 pt-2 border-t border-[#F5F5F7] text-xs font-semibold text-[#1D1D1F] flex items-baseline justify-between gap-1">
                          <span>{cost === 0 ? 'Included' : `+₹${cost.toLocaleString('en-IN')}`}</span>
                          {bundleUnits > 1 && cost > 0 && (
                            <span className="text-[10px] font-medium text-[#86868B]">
                              ₹{unitSlaCost.toLocaleString('en-IN')} × {bundleUnits}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Creative Brief, Media & Reference Links */}
              <div className="bg-white rounded-2xl p-7 sm:p-8 shadow-[0_4px_24px_rgba(0,0,0,0.04)] border border-[#E5E5E7]">
                <div className="mb-4 pb-3 border-b border-[#F5F5F7]">
                  <h2 className="text-sm font-bold tracking-tight text-[#1D1D1F]">
                    Creative Brief, Media &amp; Reference Links
                  </h2>
                </div>

                <div className="space-y-5">
                  {/* Music Reference / Video Link Section */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <label htmlFor="music-reference-input" className="text-xs font-semibold text-[#1D1D1F] block">
                        Music Reference or Video Link <span className="text-red-500 font-bold">*</span> <span className="text-[#86868B] font-normal">(Mandatory)</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleAddAdditionalUrl}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#F5F5F7] hover:bg-[#3B82F6]/10 text-[#1D1D1F] hover:text-[#3B82F6] border border-[#E5E5E7] transition-all cursor-pointer shadow-2xs"
                      >
                        <span className="text-sm font-bold leading-none">+</span>
                        <span>Add</span>
                      </button>
                    </div>

                    <div>
                      <input
                        id="music-reference-input"
                        type="url"
                        required
                        value={audioUrl}
                        onChange={(e) => setAudioUrl(e.target.value)}
                        placeholder="https://open.spotify.com/track/... or YouTube link (Mandatory)"
                        className="w-full px-4 py-2.5 rounded-xl border border-[#E5E5E7] text-xs focus:outline-none focus:border-[#3B82F6]"
                      />
                    </div>

                    {/* Additional Non-Mandatory Reference Links */}
                    {additionalUrls.map((link, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="url"
                          value={link}
                          onChange={(e) => handleUpdateAdditionalUrl(idx, e.target.value)}
                          placeholder={`Additional Reference Link #${idx + 2} (Optional)`}
                          className="flex-1 px-4 py-2.5 rounded-xl border border-[#E5E5E7] text-xs focus:outline-none focus:border-[#3B82F6]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveAdditionalUrl(idx)}
                          title="Remove this link"
                          className="w-9 h-9 rounded-xl border border-[#E5E5E7] hover:border-red-300 text-[#86868B] hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer shrink-0 text-sm font-bold"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Raw Footage Ingestion Toggle */}
                  <div className="pt-4 border-t border-[#F5F5F7] space-y-3">
                    <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#F5F5F7]/80 border border-[#E5E5E7]/70">
                      <div>
                        <span className="text-xs font-bold text-[#1D1D1F] block">
                          Provide Raw Footage Cloud Link
                        </span>
                      </div>

                      <label className="relative inline-flex items-center cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={hasRawFootage}
                          onChange={(e) => setHasRawFootage(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-[#E5E5E7] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#3B82F6]"></div>
                      </label>
                    </div>

                    {hasRawFootage ? (
                      <div className="space-y-1.5">
                        <label htmlFor="raw-footage-input" className="text-xs font-semibold text-[#1D1D1F] block">
                          Raw Footage Cloud Link <span className="text-[#86868B] font-normal">(Google Drive, Dropbox, OneDrive, WeTransfer)</span>
                        </label>
                        <input
                          id="raw-footage-input"
                          type="url"
                          value={rawFootageUrl}
                          onChange={(e) => setRawFootageUrl(e.target.value)}
                          placeholder="https://drive.google.com/drive/folders/... or WeTransfer link"
                          className="w-full px-4 py-2.5 rounded-xl border border-[#E5E5E7] text-xs focus:outline-none focus:border-[#3B82F6]"
                        />
                        <p className="text-[11px] text-[#86868B] flex items-center gap-1.5 mt-1">
                          <span>💡</span>
                          <span>Make sure link access permissions are set to &quot;Anyone with the link can view/download&quot;.</span>
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#86868B] flex items-center gap-1.5 px-1">
                        <span>📦</span>
                        <span>You can also upload or share your raw footage after checkout via WhatsApp or your client dashboard.</span>
                      </p>
                    )}
                  </div>

                  {/* Editing Notes & Directives */}
                  <div className="pt-4 border-t border-[#F5F5F7]">
                    <label className="text-xs font-semibold text-[#1D1D1F] block mb-1">
                      Editing Notes &amp; Specific Cut Directives
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Focus on emotional speeches, color tone warm filmic Rec.709, prioritize couple vows..."
                      className="w-full px-4 py-2.5 rounded-xl border border-[#E5E5E7] text-xs focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>
              </div>

            </div>

            {/* RIGHT COLUMN: Quotation Breakdown & Mobile Checkout (5 Cols) */}
            <div className="lg:col-span-5">
              <div className="lg:sticky lg:top-24 space-y-6 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto pr-0.5">
                <div className="bg-white rounded-2xl p-6 sm:p-7 shadow-[0_4px_24px_rgba(0,0,0,0.04)] border border-[#E5E5E7]">
                
                {/* Header */}
                <div className="pb-4 border-b border-[#F5F5F7]">
                  <h3 className="text-lg font-bold tracking-tight text-[#1D1D1F]">
                    Order Summary
                  </h3>
                </div>

                {/* Line Items */}
                <div className="py-4 space-y-2.5 border-b border-[#F5F5F7] text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#86868B]">Category</span>
                    <span className="font-semibold text-[#1D1D1F] uppercase">{category}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#86868B] max-w-[200px] truncate">{activeSub.label}</span>
                    <span className="font-semibold text-[#1D1D1F]">₹{baseServiceCost.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#86868B]">
                      Camera Setup{bundleUnits > 1 && angleCost > 0 ? ` (×${bundleUnits})` : ''}
                    </span>
                    <span className="font-semibold text-[#1D1D1F]">+{angleCost === 0 ? '₹0' : `₹${angleCost.toLocaleString('en-IN')}`}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#86868B]">
                      Turnaround SLA{bundleUnits > 1 && turnaroundCost > 0 ? ` (×${bundleUnits})` : ''}
                    </span>
                    <span className="font-semibold text-[#1D1D1F]">+{turnaroundCost === 0 ? '₹0' : `₹${turnaroundCost.toLocaleString('en-IN')}`}</span>
                  </div>
                  <div className="flex items-center justify-between pt-2 text-[#86868B]">
                    <span>GST (18%)</span>
                    <span className="text-[#1D1D1F] font-medium">Included in Total</span>
                  </div>
                </div>

                {/* Total Payable Box */}
                <div className="my-5 p-4 rounded-xl bg-[#F5F5F7] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-[#86868B] block uppercase font-bold tracking-wider">
                      Total Payable
                    </span>
                    <span className="text-2xl sm:text-3xl font-extrabold text-[#1D1D1F] mt-0.5 block">
                      ₹{totalPayable.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-[#86868B] bg-white px-2.5 py-1 rounded-md border border-[#E5E5E7]">
                    INR • All-Inclusive
                  </span>
                </div>

                {/* Guarantee Pills */}
                <div className="space-y-2 mb-6 text-xs text-[#86868B]">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]"></span>
                    <span>15-day raw project footage retention</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]"></span>
                    <span>30-day master cloud archive</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]"></span>
                    <span>1 complimentary revision pass included</span>
                  </div>
                </div>

                {/* Mobile Auth & Dispatch */}
                <div id="booking-mobile-input" className="pt-5 border-t border-[#F5F5F7] scroll-mt-28">
                  {isAuthenticated && user ? (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-[#F5F5F7] border border-[#E5E5E7] space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-[#1D1D1F] text-white flex items-center justify-center font-bold text-xs uppercase shrink-0">
                              {(user.full_name || user.email || 'CL').slice(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-[#1D1D1F] truncate">
                                  {user.full_name || 'Client Account'}
                                </span>
                                <span className="inline-flex items-center text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-semibold shrink-0">
                                  ✓ Logged In
                                </span>
                              </div>
                              <div className="text-[11px] text-[#86868B] truncate">
                                {user.email}
                              </div>
                            </div>
                          </div>
                        </div>

                        {user.phone ? (
                          <div className="text-[11px] text-[#86868B] flex items-center gap-1.5 pt-2 border-t border-[#E5E5E7] font-mono">
                            <span>Phone on file:</span>
                            <span className="text-[#1D1D1F] font-semibold">{user.phone}</span>
                          </div>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        id="auth-confirm-booking-btn"
                        disabled={isProcessing}
                        onClick={handleProceedToCheckout}
                        className="w-full py-3.5 rounded-xl bg-[#1D1D1F] hover:bg-[#3B82F6] text-white text-xs font-bold uppercase tracking-wider transition-all shadow-sm cursor-pointer disabled:opacity-50 mt-1 flex items-center justify-center gap-2"
                      >
                        {isProcessing ? 'Proceeding...' : 'Proceed to Checkout →'}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-3.5 bg-blue-50/70 rounded-xl border border-blue-200/70 text-left space-y-1">
                        <div className="flex items-center gap-2 text-xs font-bold text-[#1D1D1F]">
                          <span className="w-2 h-2 rounded-full bg-[#3B82F6] animate-pulse" />
                          <span>Strict Authentication Required</span>
                        </div>
                        <p className="text-[11px] text-[#86868B] leading-relaxed">
                          To protect project confidentiality and generate your GST invoice, you must verify your identity via secure WhatsApp OTP before proceeding to checkout.
                        </p>
                      </div>

                      <button
                        type="button"
                        id="auth-gate-checkout-btn"
                        disabled={isProcessing}
                        onClick={handleProceedToCheckout}
                        className="w-full py-3.5 rounded-xl bg-[#1D1D1F] hover:bg-[#3B82F6] text-white text-xs font-bold uppercase tracking-wider transition-all shadow-sm cursor-pointer disabled:opacity-50 mt-1 flex items-center justify-center gap-2"
                      >
                        {isProcessing ? 'Proceeding...' : 'Sign In to Proceed →'}
                      </button>
                      <p className="text-[10px] text-center text-[#86868B]">
                        Instant 6-digit WhatsApp verification • No password needed
                      </p>
                    </div>
                  )}

                  {/* Non-checkout Quote Lead Capture (Preserves Guest Checkout Ban) */}
                  <div className="mt-4 pt-4 border-t border-[#F5F5F7]">
                    <button
                      type="button"
                      onClick={() => setShowQuoteForm((prev) => !prev)}
                      className="w-full py-2.5 px-3 rounded-xl border border-[#E5E5E7] bg-[#F9F9FB] hover:bg-[#F5F5F7] text-[#1D1D1F] text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <span>Save &amp; Send Quote (Email / WhatsApp)</span>
                      <span className="text-[#86868B]">{showQuoteForm ? '−' : '+'}</span>
                    </button>

                    {showQuoteForm && (
                      <form onSubmit={handleSaveQuoteLead} className="mt-3 p-3.5 rounded-xl bg-[#F9F9FB] border border-[#E5E5E7] space-y-2.5">
                        <p className="text-[11px] text-[#6E6E73]">
                          Not ready to pay yet? Get this 7-day quote on email &amp; WhatsApp.
                        </p>
                        <input
                          type="text"
                          placeholder="Your Name"
                          value={quoteName}
                          onChange={(e) => setQuoteName(e.target.value)}
                          maxLength={100}
                          required
                          className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E5E7] text-xs text-[#1D1D1F] focus:outline-none focus:border-[#3B82F6]"
                        />
                        <input
                          type="email"
                          placeholder="Email Address"
                          value={quoteEmail}
                          onChange={(e) => setQuoteEmail(e.target.value)}
                          maxLength={200}
                          required
                          className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E5E7] text-xs text-[#1D1D1F] focus:outline-none focus:border-[#3B82F6]"
                        />
                        <div className="flex items-center h-9 rounded-lg bg-white border border-[#E5E5E7] overflow-hidden focus-within:border-[#3B82F6]">
                          <span className="px-2.5 h-full flex items-center bg-[#F5F5F7] border-r border-[#E5E5E7] text-[11px] font-semibold text-[#1D1D1F] shrink-0">
                            🇮🇳 +91
                          </span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            placeholder="10-digit WhatsApp number"
                            value={quotePhone}
                            onChange={(e) => setQuotePhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                            maxLength={10}
                            required
                            className="w-full h-full px-2.5 text-xs text-[#1D1D1F] focus:outline-none"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[#6E6E73] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={quoteWhatsappOptIn}
                            onChange={(e) => setQuoteWhatsappOptIn(e.target.checked)}
                            className="rounded border-[#E5E5E7]"
                          />
                          <span>Send quote updates on WhatsApp (10 AM–10 PM IST)</span>
                        </label>
                        {quoteStatus.type === 'error' && (
                          <p className="text-[11px] text-red-600 font-medium">{quoteStatus.message}</p>
                        )}
                        {quoteStatus.type === 'success' && (
                          <p className="text-[11px] text-emerald-700 font-medium">{quoteStatus.message}</p>
                        )}
                        <button
                          type="submit"
                          disabled={quoteStatus.type === 'submitting'}
                          className="w-full py-2.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {quoteStatus.type === 'submitting' ? 'Saving Quote...' : 'Email & Save Quote →'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>

              </div>
            </div>
          </div>

          </div>
        </section>

        {/* Mobile Sticky Floating Price Bar (Screen < lg) */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E5E7] px-6 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] flex items-center justify-between">
          <div>
            <span className="text-[10px] text-[#86868B] block uppercase font-bold tracking-wider">
              Total
            </span>
            <span className="text-xl font-extrabold text-[#1D1D1F]">
              ₹{totalPayable.toLocaleString('en-IN')}
            </span>
          </div>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleProceedToCheckout}
            className="px-4 py-2 rounded-xl bg-[#1D1D1F] hover:bg-[#3B82F6] text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isProcessing ? 'Proceeding...' : isAuthenticated ? 'Proceed to Checkout →' : 'Sign In to Proceed →'}
          </button>
        </div>

      </div>
    </main>
  );
}

