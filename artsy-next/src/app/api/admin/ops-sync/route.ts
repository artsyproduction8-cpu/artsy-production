import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth-cookie';
import { supabaseAdmin, supabase as anonSupabase } from '@/lib/supabase';
import { createErrorResponse } from '@/lib/api-response';
import { formatPublicCreatorName } from '@/lib/masking';

export const dynamic = 'force-dynamic';

function timingSafeBearerMatch(authHeader: string | null, expectedSecret?: string): boolean {
  if (!authHeader || !expectedSecret) return false;
  const expected = `Bearer ${expectedSecret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * GET /api/admin/ops-sync
 * Pull-based synchronization feed for local/offline automation (n8n -> Twenty CRM / Listmonk).
 * Secured via OPS_SYNC_SECRET / CRON_SECRET Bearer token or authenticated Admin session.
 *
 * Zero-Trust & PII Invariant:
 * - Never exposes Supabase service_role credentials.
 * - Strictly sanitizes creators using public_display_name / formatPublicCreatorName.
 * - Never returns PAN, Bank Account, IFSC, or full private legal KYC names.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const syncSecret = process.env.OPS_SYNC_SECRET || process.env.CRON_SECRET;
  const hasSecretAccess = timingSafeBearerMatch(authHeader, syncSecret);

  if (!hasSecretAccess) {
    const authUser = await getAuthenticatedUser(request);
    if (!authUser || !['admin', 'super_admin'].includes(authUser.role)) {
      return NextResponse.json({ error: 'Unauthorized: Valid sync token or admin session required' }, { status: 401 });
    }
  }

  const dbClient = supabaseAdmin || anonSupabase;
  if (!dbClient || typeof dbClient.from !== 'function') {
    return createErrorResponse('Database client unavailable', 'Database service unavailable', 503);
  }

  const { searchParams } = new URL(request.url);
  const rawSince = searchParams.get('since');
  const defaultSince = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const parsedSince = rawSince && !Number.isNaN(Date.parse(rawSince)) ? new Date(rawSince).toISOString() : defaultSince;

  try {
    const [leadsRes, ordersRes, creatorsRes, projectsRes] = await Promise.all([
      dbClient
        .from('leads')
        .select('id, name, email, phone, category, project_budget, message, status, created_at')
        .gte('created_at', parsedSince)
        .order('created_at', { ascending: false })
        .limit(100),

      dbClient
        .from('orders')
        .select('id, order_number, client_name, client_email, client_phone, service_key, gross_amount, status, requirements_snapshot, created_at, paid_at')
        .gte('created_at', parsedSince)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(100),

      dbClient
        .from('creator_profiles')
        .select('id, public_display_name, public_specialty, skills, software, approval_status, onboarding_status, is_public, created_at, updated_at, users:users!creator_profiles_id_fkey(full_name, studio_details)')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(100),

      dbClient
        .from('projects')
        .select('id, project_number, title, status, created_at, updated_at')
        .gte('updated_at', parsedSince)
        .order('updated_at', { ascending: false })
        .limit(50),
    ]);

    const leads = (leadsRes.data || []).map((lead: any) => ({
      id: lead.id,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      category: lead.category,
      budget: lead.project_budget || null,
      message: lead.message || null,
      status: lead.status,
      createdAt: lead.created_at,
    }));

    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const pendingOrders = (ordersRes.data || [])
      .filter((o: any) => o.status === 'payment_pending' || o.status === 'created')
      .map((o: any) => ({
        id: o.id,
        orderNumber: o.order_number,
        clientName: o.client_name || 'Client',
        clientEmail: o.client_email || null,
        clientPhone: o.client_phone || null,
        serviceKey: o.service_key,
        amountInr: Math.round((Number(o.gross_amount || 0)) / 100),
        status: o.status,
        needsFollowup:
          new Date(o.created_at).getTime() <= twoHoursAgo &&
          !o.requirements_snapshot?.followup_reminded_at,
        createdAt: o.created_at,
      }));

    const paidOrders = (ordersRes.data || [])
      .filter((o: any) => o.status === 'paid')
      .map((o: any) => ({
        id: o.id,
        orderNumber: o.order_number,
        clientName: o.client_name || 'Client',
        serviceKey: o.service_key,
        amountInr: Math.round((Number(o.gross_amount || 0)) / 100),
        paidAt: o.paid_at || o.created_at,
      }));

    // Strict PII Firewall: Never expose full legal name, PAN, Bank Account, or IFSC
    const creators = (creatorsRes.data || []).map((c: any) => {
      const userObj = Array.isArray(c.users) ? c.users[0] : c.users;
      const studioDetails = userObj?.studio_details || {};
      const safeName =
        c.public_display_name && c.public_display_name.trim()
          ? formatPublicCreatorName(c.public_display_name)
          : formatPublicCreatorName(userObj?.full_name) || 'Artsy Creator';

      return {
        id: c.id,
        publicDisplayName: safeName,
        specialty: c.public_specialty || 'Post-Production Editor',
        skills: Array.isArray(c.skills) ? c.skills : [],
        software: Array.isArray(c.software) ? c.software : [],
        city: studioDetails.city || studioDetails.location || null,
        approvalStatus: c.approval_status || c.onboarding_status || 'pending',
        isPublic: Boolean(c.is_public),
        createdAt: c.created_at,
      };
    });

    const projects = (projectsRes.data || []).map((p: any) => ({
      id: p.id,
      projectNumber: p.project_number,
      title: p.title,
      status: p.status,
      updatedAt: p.updated_at,
    }));

    return NextResponse.json({
      success: true,
      syncedAt: new Date().toISOString(),
      since: parsedSince,
      counts: {
        leads: leads.length,
        pendingOrders: pendingOrders.length,
        paidOrders: paidOrders.length,
        creators: creators.length,
        projects: projects.length,
      },
      leads,
      pendingOrders,
      paidOrders,
      creators,
      projects,
    });
  } catch (err: unknown) {
    return createErrorResponse(err, 'Failed to generate ops sync feed', 500);
  }
}
