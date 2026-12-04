import { NextRequest, NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { sendEmail, resolveProductionBaseUrl } from '@/lib/email/dispatcher';
import { emitSignedOpsEvent } from '@/lib/ops/events';

const ALLOWED_LEAD_CATEGORIES = new Set(['wedding', 'brand', 'corporate', 'personal', 'other']);

function normalizeLeadCategory(raw?: string): 'wedding' | 'brand' | 'corporate' | 'personal' | 'other' {
  const val = String(raw || '').trim().toLowerCase();
  if (ALLOWED_LEAD_CATEGORIES.has(val)) {
    return val as 'wedding' | 'brand' | 'corporate' | 'personal' | 'other';
  }
  if (val.includes('wedding')) return 'wedding';
  if (val.includes('brand') || val.includes('ugc') || val.includes('store') || val.includes('product')) return 'brand';
  if (val.includes('corporate') || val.includes('event') || val.includes('agency')) return 'corporate';
  if (val.includes('personal') || val.includes('birthday') || val.includes('maternity')) return 'personal';
  return 'other';
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function POST(request: NextRequest) {
  // L3: Rate limit leads submission per IP (5 per hour)
  const ip = getClientIp(request);
  const limit = await checkRateLimit(`lead_${ip}`, 'api', 5, 3600);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many inquiries from your network. Please wait ${Math.ceil(limit.resetSeconds / 60)} minutes.` },
      { status: 429 }
    );
  }

  // M9: Safe JSON parsing
  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  try {
    const {
      name,
      email,
      phone,
      category,
      message,
      project_budget,
      website,
      honeypot,
      source,
      whatsappOptIn,
      referralCode,
      quoteSummary,
    } = body;

    // Anti-spam Honeypot: Drop bot submissions silently without alerting attacker
    if (website || honeypot) {
      console.warn('[LEADS HONEYPOT] Bot submission trapped and dropped silently.');
      return NextResponse.json({
        success: true,
        message: 'Inquiry received. Our dispatch desk will contact you within 2 business hours.',
      });
    }

    if (!name || !email || !phone) {
      return NextResponse.json(
        { error: 'Name, email, and phone number are required.' },
        { status: 400 }
      );
    }

    // L4: Enforce max field lengths and format validation
    const trimmedName = String(name).trim();
    const trimmedEmail = String(email).trim().toLowerCase();
    const rawDigits = String(phone).replace(/\D/g, '');
    const trimmedPhone = rawDigits.length === 10 ? `+91${rawDigits}` : String(phone).trim();
    const normalizedCategory = normalizeLeadCategory(category);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 });
    }

    if (rawDigits.length < 8 || rawDigits.length > 15) {
      return NextResponse.json({ error: 'Please provide a valid phone number.' }, { status: 400 });
    }

    if (trimmedName.length > 100) {
      return NextResponse.json({ error: 'Name must not exceed 100 characters.' }, { status: 400 });
    }
    if (trimmedEmail.length > 200) {
      return NextResponse.json({ error: 'Email must not exceed 200 characters.' }, { status: 400 });
    }

    const cleanReferral = referralCode ? String(referralCode).trim().slice(0, 60) : null;
    const cleanSource = source === 'book_quote' ? 'book_quote' : 'contact_form';
    const hasWhatsAppOptIn = Boolean(whatsappOptIn);

    const messageParts: string[] = [];
    if (quoteSummary && typeof quoteSummary === 'object') {
      const serviceTitle = String(quoteSummary.serviceName || quoteSummary.subCategory || normalizedCategory).slice(0, 120);
      const angleLabel = String(quoteSummary.angleLabel || quoteSummary.angles || 'single').slice(0, 60);
      const slaLabel = String(quoteSummary.turnaroundLabel || quoteSummary.turnaround || 'standard').slice(0, 60);
      const totalNum = Number(quoteSummary.totalPayable || 0);
      messageParts.push(
        `[Quote Configurator] ${serviceTitle} | Angles: ${angleLabel} | SLA: ${slaLabel}${totalNum > 0 ? ` | Estimate: ₹${totalNum.toLocaleString('en-IN')}` : ''}`
      );
    }
    if (message) {
      messageParts.push(String(message).trim());
    }
    if (hasWhatsAppOptIn) {
      messageParts.push('[WhatsApp Opt-In: Yes]');
    }
    if (cleanReferral) {
      messageParts.push(`[Referral: ${cleanReferral}]`);
    }
    messageParts.push(`[Source: ${cleanSource}]`);

    const finalMessage = messageParts.join('\n').slice(0, 5000) || null;
    const resolvedBudget = project_budget
      ? String(project_budget).trim().slice(0, 50)
      : quoteSummary?.totalPayable
      ? `₹${Number(quoteSummary.totalPayable).toLocaleString('en-IN')}`
      : null;

    const ip_address = ip !== 'anon' ? ip : null;
    const user_agent = request.headers.get('user-agent') || null;

    const leadData = {
      name: trimmedName,
      email: trimmedEmail,
      phone: trimmedPhone,
      category: normalizedCategory,
      message: finalMessage,
      project_budget: resolvedBudget,
      status: 'new',
      ip_address,
      user_agent,
      created_at: new Date().toISOString(),
    };

    const db = supabaseAdmin || supabase;
    let insertedId: string | undefined;
    if (db && typeof db.from === 'function') {
      const { data: insertedRow, error } = await db
        .from('leads')
        .insert([leadData])
        .select('id')
        .maybeSingle();

      if (error) {
        console.error('Error inserting lead to Supabase:', error?.message || 'DB Error');
      } else {
        insertedId = insertedRow?.id;
      }
    }

    // Send instant quote confirmation email when captured from /book configurator
    if (cleanSource === 'book_quote' && quoteSummary) {
      const baseUrl = resolveProductionBaseUrl();
      const serviceTitle = escapeHtml(String(quoteSummary.serviceName || normalizedCategory));
      const slaText = escapeHtml(String(quoteSummary.turnaroundLabel || 'Standard Delivery'));
      const totalFormatted = quoteSummary.totalPayable
        ? `₹${Number(quoteSummary.totalPayable).toLocaleString('en-IN')}`
        : escapeHtml(resolvedBudget || 'Custom');

      sendEmail({
        to: trimmedEmail,
        subject: `Your Artsy Production Quote — ${String(quoteSummary.serviceName || normalizedCategory)}`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1D1D1F;border:1px solid #E5E5E7;border-radius:12px;">
            <p style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;color:#6E6E73;margin:0 0 8px;">Artsy Production • Quote Summary</p>
            <h2 style="margin:0 0 16px;font-size:20px;">Hi ${escapeHtml(trimmedName)}, here is your estimate</h2>
            <div style="background:#F5F5F7;padding:16px;border-radius:10px;margin-bottom:16px;">
              <p style="margin:4px 0;"><strong>Package:</strong> ${serviceTitle}</p>
              <p style="margin:4px 0;"><strong>Delivery Speed:</strong> ${slaText}</p>
              <p style="margin:4px 0;"><strong>Estimated Total (incl. GST):</strong> ${totalFormatted}</p>
            </div>
            <p style="font-size:14px;line-height:1.5;color:#424245;">Your quote is valid for 7 days. Ready to lock an editor and upload raw footage? Continue anytime from your booking link below.</p>
            <a href="${baseUrl}/book?category=${encodeURIComponent(normalizedCategory)}" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#1D1D1F;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">Resume Booking →</a>
          </div>
        `,
      }).catch((err) => {
        console.warn('[LEADS] Quote email send warning:', err?.message || err);
      });
    }

    // Optional real-time signed webhook push to local/remote n8n (if configured)
    await emitSignedOpsEvent(cleanSource === 'book_quote' ? 'quote.requested' : 'lead.captured', {
      leadId: insertedId || null,
      name: trimmedName,
      email: trimmedEmail,
      phone: trimmedPhone,
      category: normalizedCategory,
      budget: resolvedBudget,
      source: cleanSource,
      whatsappOptIn: hasWhatsAppOptIn,
      referralCode: cleanReferral,
    });

    return NextResponse.json({
      success: true,
      message:
        cleanSource === 'book_quote'
          ? 'Quote saved! Check your email—our studio desk will reach out during 10 AM–10 PM IST.'
          : 'Inquiry received. Our dispatch desk will contact you within 2 business hours.',
    });
  } catch (err: unknown) {
    console.error('Lead submission exception:', err);
    // M10: Error masking
    return NextResponse.json(
      { error: 'Failed to process inquiry. Please try again or email dispatch directly.' },
      { status: 500 }
    );
  }
}
