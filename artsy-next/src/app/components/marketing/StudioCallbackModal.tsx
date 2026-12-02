'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';

interface StudioCallbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: string;
}

/**
 * Clean, understated modal allowing prospective clients and studios
 * to request a callback or discuss a trial edit via /api/leads.
 */
export default function StudioCallbackModal({
  isOpen,
  onClose,
  defaultCategory = 'wedding',
}: StudioCallbackModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState(defaultCategory);
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setCategory(defaultCategory);
  }, [defaultCategory]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('submitting');
    setErrorMsg('');

    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          category,
          message: notes.trim() || 'Requested quick studio callback from website.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit request. Please try again.');
      }
      setStatus('success');
      setName('');
      setPhone('');
      setEmail('');
      setNotes('');
    } catch (err: unknown) {
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="studio-callback-title"
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl border border-[#E5E5E7] shadow-2xl p-6 sm:p-8 relative text-[#1D1D1F]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-5 right-5 w-8 h-8 rounded-full bg-[#F5F5F7] hover:bg-[#E5E5E7] text-[#1D1D1F] flex items-center justify-center text-sm font-semibold transition-colors cursor-pointer"
        >
          ✕
        </button>

        {status === 'success' ? (
          <div className="py-4 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center mx-auto text-xl font-bold">
              ✓
            </div>
            <div>
              <h3 id="studio-callback-title" className="text-xl font-extrabold tracking-tight text-[#1D1D1F]">
                Callback Scheduled
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#6E6E73] leading-relaxed">
                Our post-production desk has received your details and will reach out shortly on WhatsApp or phone.
              </p>
            </div>
            <div className="pt-2 flex flex-col gap-2.5">
              <a
                href="https://wa.me/918369251112?text=Hi%20Artsy,%20I%20just%20requested%20a%20callback%20on%20your%20website."
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 rounded-xl bg-[#1D1D1F] hover:bg-[#2563EB] text-white text-xs font-semibold uppercase tracking-wider transition-colors text-center"
              >
                Message Now on WhatsApp ↗
              </a>
              <button
                type="button"
                onClick={() => {
                  setStatus('idle');
                  onClose();
                }}
                className="w-full py-2.5 rounded-xl text-xs font-semibold text-[#6E6E73] hover:text-[#1D1D1F] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="pr-8">
              <h3 id="studio-callback-title" className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#1D1D1F]">
                Request a Studio Callback
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-[#6E6E73] leading-relaxed">
                Share your contact details for volume quotes, sample test edits, or quick timeline advice.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {status === 'error' && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              <div>
                <label htmlFor="cb-name" className="block text-[11px] font-bold uppercase tracking-wider text-[#6E6E73] mb-1.5">
                  Your Name or Studio *
                </label>
                <input
                  id="cb-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav / Studio Lumiere"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9F9FB] border border-[#E5E5E7] text-sm text-[#1D1D1F] focus:outline-none focus:border-[#2563EB] focus:bg-white transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="cb-phone" className="block text-[11px] font-bold uppercase tracking-wider text-[#6E6E73] mb-1.5">
                    Phone / WhatsApp *
                  </label>
                  <input
                    id="cb-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9F9FB] border border-[#E5E5E7] text-sm text-[#1D1D1F] focus:outline-none focus:border-[#2563EB] focus:bg-white transition-colors"
                  />
                </div>
                <div>
                  <label htmlFor="cb-email" className="block text-[11px] font-bold uppercase tracking-wider text-[#6E6E73] mb-1.5">
                    Email Address *
                  </label>
                  <input
                    id="cb-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="studio@domain.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9F9FB] border border-[#E5E5E7] text-sm text-[#1D1D1F] focus:outline-none focus:border-[#2563EB] focus:bg-white transition-colors"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cb-category" className="block text-[11px] font-bold uppercase tracking-wider text-[#6E6E73] mb-1.5">
                  Editing Service
                </label>
                <select
                  id="cb-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9F9FB] border border-[#E5E5E7] text-sm text-[#1D1D1F] focus:outline-none focus:border-[#2563EB] focus:bg-white transition-colors"
                >
                  <option value="wedding">Wedding Highlight / Teaser</option>
                  <option value="reels">Instagram Reels &amp; Short-Form</option>
                  <option value="pre-wedding">Pre-Wedding Love Story</option>
                  <option value="white-label">White-Label Monthly Retainer</option>
                  <option value="brand">Brand &amp; Commercial Film</option>
                  <option value="corporate">Corporate &amp; Event Video</option>
                </select>
              </div>

              <div>
                <label htmlFor="cb-notes" className="block text-[11px] font-bold uppercase tracking-wider text-[#6E6E73] mb-1.5">
                  Footage Link or Project Note (Optional)
                </label>
                <input
                  id="cb-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional: e.g. 2 weddings/month or Drive link"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9F9FB] border border-[#E5E5E7] text-sm text-[#1D1D1F] focus:outline-none focus:border-[#2563EB] focus:bg-white transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={status === 'submitting'}
                className="w-full py-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold uppercase tracking-wider transition-all shadow-sm cursor-pointer"
              >
                {status === 'submitting' ? 'Sending...' : 'Request Callback →'}
              </button>

              <div className="pt-1 flex items-center justify-between text-[11px] text-[#86868B]">
                <span>Strict NDA · No obligation</span>
                <Link href="/book" onClick={onClose} className="text-[#2563EB] hover:underline font-medium">
                  Or book online directly →
                </Link>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
