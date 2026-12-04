import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '@/lib/supabase';
import { sendEmail, resolveProductionBaseUrl } from '@/lib/email/dispatcher';
import { createErrorResponse } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

function timingSafeCronMatch(authHeader: string | null, expectedSecret?: string): boolean {
  if (!authHeader || !expectedSecret) return false;
  const expected = `Bearer ${expectedSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * GET /api/cron/lead-followups
 * Automated 24h-72h follow-up & post-approval testimonial/referral dispatcher.
 * Secured by CRON_SECRET so it runs 24/7 on Vercel Cron or automatically from local n8n (10 AM-8 PM IST).
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'Server misconfigured' }, { status: 500 });
  }

  if (!timingSafeCronMatch(request.headers.get('authorization'), cronSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!supabase || typeof supabase.from !== 'function') {
    return createErrorResponse('Database unavailable', 'Database client unavailable', 503);
  }

  const now = Date.now();
  const minAgeIso = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const maxAgeIso = new Date(now - 72 * 60 * 60 * 1000).toISOString();
  const baseUrl = resolveProductionBaseUrl();

  const orderFollowups: string[] = [];
  const leadFollowups: string[] = [];
  const testimonialAsks: string[] = [];

  try {
    // 1. Follow up on payment_pending orders aged 24h-72h (once only)
    const { data: pendingOrders } = await supabase
      .from('orders')
      .select('id, order_number, client_name, client_email, service_key, gross_amount, requirements_snapshot, created_at')
      .in('status', ['payment_pending', 'created'])
      .lte('created_at', minAgeIso)
      .gte('created_at', maxAgeIso)
      .limit(25);

    for (const order of pendingOrders || []) {
      const snapshot = (order.requirements_snapshot || {}) as Record<string, any>;
      if (snapshot.followup_reminded_at || !order.client_email) continue;

      const amountInr = Math.round(Number(order.gross_amount || 0) / 100);
      const emailRes = await sendEmail({
        to: order.client_email,
        subject: `Complete Your Artsy Booking — Order #${order.order_number}`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1D1D1F;border:1px solid #E5E5E7;border-radius:12px;">
            <p style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;color:#6E6E73;margin:0 0 8px;">Artsy Production • Booking Reminder</p>
            <h2 style="margin:0 0 12px;font-size:20px;">Hi ${order.client_name || 'there'}, your booking is waiting</h2>
            <p style="font-size:14px;line-height:1.5;color:#424245;">Your configured project (<strong>#${order.order_number}</strong>${amountInr > 0 ? `, ₹${amountInr.toLocaleString('en-IN')}` : ''}) is saved and ready for checkout.</p>
            <a href="${baseUrl}/book/checkout" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#1D1D1F;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">Complete Checkout →</a>
          </div>
        `,
      });

      if (emailRes.success) {
        await supabase
          .from('orders')
          .update({
            requirements_snapshot: {
              ...snapshot,
              followup_reminded_at: new Date().toISOString(),
            },
            updated_at: new Date().toISOString(),
          })
          .eq('id', order.id);

        orderFollowups.push(order.order_number);
      }
    }

    // 2. Follow up on 'new' leads aged 24h-72h and transition status -> 'contacted'
    const { data: newLeads } = await supabase
      .from('leads')
      .select('id, name, email, category, project_budget, created_at')
      .eq('status', 'new')
      .lte('created_at', minAgeIso)
      .gte('created_at', maxAgeIso)
      .limit(25);

    for (const lead of newLeads || []) {
      if (!lead.email) continue;
      const emailRes = await sendEmail({
        to: lead.email,
        subject: `Still planning your ${lead.category} edit? — Artsy Production`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1D1D1F;border:1px solid #E5E5E7;border-radius:12px;">
            <p style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;color:#6E6E73;margin:0 0 8px;">Artsy Production • Studio Check-In</p>
            <h2 style="margin:0 0 12px;font-size:20px;">Hi ${lead.name}, need help finalizing your cut?</h2>
            <p style="font-size:14px;line-height:1.5;color:#424245;">Your inquiry${lead.project_budget ? ` (${lead.project_budget})` : ''} is active with our studio desk. Reply directly to this email or resume your booking anytime.</p>
            <a href="${baseUrl}/book?category=${encodeURIComponent(lead.category || 'wedding')}" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#1D1D1F;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">Configure Your Project →</a>
          </div>
        `,
      });

      if (emailRes.success) {
        await supabase
          .from('leads')
          .update({ status: 'contacted' })
          .eq('id', lead.id);
        leadFollowups.push(lead.id);
      }
    }

    // 3. Automated post-approval testimonial & referral link outreach (24h-72h after approval)
    const { data: completedProjects } = await supabase
      .from('projects')
      .select('id, order_id, title, status, updated_at')
      .in('status', ['approved', 'auto_approved', 'completed'])
      .lte('updated_at', minAgeIso)
      .gte('updated_at', maxAgeIso)
      .limit(20);

    for (const proj of completedProjects || []) {
      if (!proj.order_id) continue;
      const { data: ord } = await supabase
        .from('orders')
        .select('id, order_number, client_name, client_email, requirements_snapshot')
        .eq('id', proj.order_id)
        .maybeSingle();

      if (!ord || !ord.client_email) continue;
      const snap = (ord.requirements_snapshot || {}) as Record<string, any>;
      if (snap.testimonial_asked_at) continue;

      const refTag = String(ord.order_number || proj.id.slice(0, 8)).replace(/[^a-zA-Z0-9_-]/g, '');
      const emailRes = await sendEmail({
        to: ord.client_email,
        subject: `How was your final edit for ${proj.title || 'your film'}? — Artsy Production`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#1D1D1F;border:1px solid #E5E5E7;border-radius:12px;">
            <p style="font-size:12px;text-transform:uppercase;letter-spacing:1.2px;color:#6E6E73;margin:0 0 8px;">Artsy Production • Client Feedback &amp; Referral</p>
            <h2 style="margin:0 0 12px;font-size:20px;">Hi ${ord.client_name || 'there'}, hope you love your final cut!</h2>
            <p style="font-size:14px;line-height:1.5;color:#424245;">We'd love a quick 1-line review on how the edit turned out—just reply to this email. Know a creator, couple, or brand needing post-production? Share your personal referral link below:</p>
            <div style="background:#F5F5F7;padding:12px;border-radius:8px;font-family:monospace;font-size:12px;margin:12px 0;">${baseUrl}/book?ref=${encodeURIComponent(refTag)}</div>
            <a href="${baseUrl}/client/masters" style="display:inline-block;margin-top:8px;padding:10px 18px;background:#1D1D1F;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:13px;font-weight:600;">Open Your Final Masters →</a>
          </div>
        `,
      });

      if (emailRes.success) {
        await supabase
          .from('orders')
          .update({
            requirements_snapshot: {
              ...snap,
              testimonial_asked_at: new Date().toISOString(),
            },
            updated_at: new Date().toISOString(),
          })
          .eq('id', ord.id);

        testimonialAsks.push(ord.order_number);
      }
    }

    return NextResponse.json({
      success: true,
      orderFollowupsCount: orderFollowups.length,
      leadFollowupsCount: leadFollowups.length,
      testimonialAsksCount: testimonialAsks.length,
      orderFollowups,
      leadFollowups,
      testimonialAsks,
    });
  } catch (err: unknown) {
    return createErrorResponse(err, 'Failed to process automated lead followups', 500);
  }
}
