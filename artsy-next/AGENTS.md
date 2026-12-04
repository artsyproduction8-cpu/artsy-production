# ARTSY PRODUCTION — CANONICAL AGENTS MEMORY BANK & AUTONOMOUS SYSTEM
=============================================================================
**Document Version:** 4.0 (Enterprise Security, Strict Auth & Mobile-First Production Standard)  
**Target Environment:** Node.js v20+, Next.js 16.4.3 (App Router), Supabase PostgreSQL (Mumbai), Vercel Edge, Razorpay Live  
**Primary Source of Truth:** `AGENTS.md`  

> [!IMPORTANT]
> **MANDATORY DIRECTIVE FOR ALL FUTURE AI AGENTS:**
> You MUST read this document in its entirety before analyzing, modifying, or creating any code in this repository.
> Every engineering action must strictly uphold the state machines, zero-trust security invariants, financial formulas, mobile-first design system, and the autonomous self-auditing loop defined below.
> Never bypass these invariants for convenience or development velocity.

---

## 1. EXACT ARCHITECTURE & DATABASE TOPOLOGY

Artsy Production operates an enterprise-grade video post-production platform connecting elite creative clients with vetted freelance editors and colorists under studio oversight.

### 1.1 Technical Stack & Infrastructure Components
| Layer | Technology | Configuration & Invariants |
| :--- | :--- | :--- |
| **Framework** | Next.js 16.4.3 (App Router) | React 19.2.8, Tailwind CSS v4, Webpack compiler (`next build --webpack`). |
| **Language Runtime** | Node.js v20+ / TypeScript 5 | Strict typing enforced (`noEmit: true`, `strict: true`). Zero implicit `any`. |
| **Database** | Supabase PostgreSQL | Hosted on AWS `ap-south-1` (Mumbai). TLS 1.3 enforced. |
| **RLS Mode** | Zero-Trust Server Lockdown | Public/anon access revoked across public schema. Direct client queries forbidden. Backend operations use `service_role` paired with `x-artsy-server-auth` internal header. |
| **Edge Middleware** | Next.js Edge Middleware (`src/middleware.ts`) | Distributed IP rate limiting, strict CORS origin validation, payload caps (2MB API, 10MB storage), route protection. |
| **Payment Gateway** | Razorpay | 2.0% gateway fee + 18% GST on fee. SHA256 HMAC webhook verification with 5-minute replay guard and unique idempotency keys. |
| **Raw File Storage** | Backblaze B2 (S3-compatible) | Bucket: `artsy-production-raw-footage`, Endpoint: `s3.us-west-004.backblazeb2.com`, Region: `us-west-004`. 15-minute presigned upload URLs with mediainfo container validation. |
| **Review Video CDN** | Bunny Stream / Bunny CDN | Pull zones: `video.bunnycdn.com`, `*.b-cdn.net`. Transcoded HLS 1080p proxies with burnt-in timecodes and dynamic client watermarking. |
| **Notifications** | Meta WhatsApp Cloud API & Resend | WhatsApp HSM transactional templates (`graph.facebook.com/v23.0`) using registered `artsy_otp_verification` template + Resend transactional email dispatcher. |
| **PII Encryption** | Node `crypto` & PostgreSQL `pgcrypto` | AES-256-GCM authenticated encryption for sensitive banking and tax data (PAN, Bank Account, IFSC). |

### 1.2 Core Database Tables & Schema Invariants
| Table Name | Primary Key | Key Invariants, Security Rules & Columns |
| :--- | :--- | :--- |
| `public.users` | `UUID` | Master directory. Enforces unique email and phone. Contains `role` (`client`, `freelancer`, `admin`, `super_admin`), `status`, `token_version` ($\ge 2$), and soft-delete marker `deleted_at`. |
| `public.creator_profiles` | `UUID (FK users.id)` | Freelancer vetting profile. Contains encrypted banking details (`pan_encrypted`, `bank_account_encrypted`, `ifsc_encrypted`), `skills`, `software`, `portfolio_url`, `approval_status`, plus Migration 014 columns: `hardware_config TEXT`, `sample_url_1 TEXT`, `sample_url_2 TEXT`, `sample_url_3 TEXT`, and `agreement_signed_at TIMESTAMPTZ`. |
| `public.creator_agreements` | `UUID` | Master Service Agreement & Non-Disclosure Agreement ledger. Tracks `user_id`, `legal_name TEXT`, `agreement_signed_at TIMESTAMPTZ`, IP address, and agreement version. |
| `public.services` | `UUID` | Master service catalog (Wedding, Brand, Corporate, Personal). Stores canonical base prices in paise. |
| `public.pricing_rules` | `UUID` | Structured pricing rules for camera angles, turnaround SLA tiers, and 4K master rendering. |
| `public.quotes` | `UUID` | Immutable snapshot of client order configurations with a strict 7-day validity limit. |
| `public.orders` | `UUID` | Primary commerce record. Tracks gross amount, GST liability, net amount, Razorpay order references, and `client_id` strictly bound to the authenticated user. |
| `public.payments` | `UUID` | **WORM Immutable Table.** Captures gateway transaction receipts. Updates and deletes are blocked by PostgreSQL triggers. |
| `public.projects` | `UUID` | Production workstation lifecycle with a 32-status state machine. |
| `public.assignments` | `UUID` | Work dispatch ledger linking vetted creators to approved projects. |
| `public.file_records` | `UUID` | Ingested footage metadata, presigned B2 storage keys, and BunnyCDN video IDs. |
| `public.creator_payouts` | `UUID` | Creator compensation ledger. Tracks gross share (70%), statutory TDS deductions (2%), and NEFT payment states. |
| `public.credit_notes` | `UUID` | Append-only corrective ledger for refunds, price adjustments, and cancellations. |
| `public.audit_logs` | `UUID` | Append-only security audit trail recording all administrative disclosures, PAN reveals, and status alterations. |

### 1.3 Write-Once-Read-Many (WORM) Immutability Trigger
To guarantee financial integrity and regulatory compliance under Indian financial laws, `public.payments` is protected by database triggers `trg_block_payments_update` and `trg_block_payments_delete`:
- Any `UPDATE` or `DELETE` executed against `public.payments` raises an immediate PostgreSQL exception with error code `23514` (`check_violation`).
- Financial corrections, chargebacks, reversals, or adjustments MUST be written to `public.credit_notes` or `public.creator_payouts` as append-only records.

### 1.4 Zero-Trust Row Level Security (RLS) Policy
- All public tables have `ENABLE ROW LEVEL SECURITY` enforced.
- Direct table access permissions (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) are strictly **REVOKED** from `anon`, `authenticated`, and untrusted roles.
- Backend server operations utilize `service_role` paired with the internal authorization function `is_server_authorized()` checking header `x-artsy-server-auth`.
- **Absolute Rule:** React Client Components (`'use client'`) are strictly forbidden from importing `@supabase/supabase-js` or querying the database directly. All mutations and data fetches must traverse authenticated server API routes.
- **Creator Profile & Audit Log RLS Invariant:** RLS policies on `creator_profiles` must never execute subqueries against `creator_profiles` itself (which triggers PostgreSQL error `42P17: infinite recursion detected in policy`). Updates and inserts are authorized via `is_server_authorized()` or admin role. `audit_logs` permits inserts via `is_server_authorized()`.
- **Admin Panel Data Inspection Standard:** The studio owner/admin suite (`/admin/*`) strictly displays full, unmasked details (decrypted PAN, full bank account number, IFSC code, phone, email, hardware configuration, and portfolio links) so administrators can verify creators, reconcile payouts, and settle accounts without redaction or masking.
- **Creator PII & Public Identity Masking Invariant:** When client-facing endpoints or pages display assigned or preferred editors (e.g., in `/client/projects`, `/client/projects/[id]`, `/client/review`, or the client dashboard), the system MUST strictly resolve the creator's curated `public_display_name` from `creator_profiles` (e.g., "Shiva", "Deepak S") or apply `formatPublicCreatorName(full_name)` (e.g. "Shivratan K"). Under NO circumstances may a creator's full private legal name (such as "Shivratan kripashankar kanojiya") be leaked or exposed in client payloads, headers, or review cards.
- **Financial PII Storage & Transmission Lockdown Invariant:** Unencrypted banking and tax credentials (`pan`, `bankAccount`, `ifsc`) are strictly forbidden from being stored in the `users.studio_details` JSONB column. All banking details must reside exclusively in `creator_profiles` encrypted with AES-256-GCM (`encryptPII`). When returned through `/api/user/me` or `/api/auth/session`, `studio_details` must be sanitized with `maskPAN`, `maskBankAccount`, and `maskIFSC`. In `/api/user/update-profile`, updates to `bank_account_number` and `bank_ifsc_code` must strictly be encrypted via `encryptPII`. Furthermore, client authentication handlers (`/auth/login`) strictly strip all banking keys before writing to browser `localStorage`.

---

## 2. STRICT AUTHENTICATION, RATE LIMITING & SECURITY GATES

Authentication is completely decoupled from vulnerable client-side magic links or raw third-party tokens. It is powered by a proprietary, cryptographically signed HTTP-only HMAC session system.

### 2.1 Dual-Credential Verification Flow
```mermaid
sequenceDiagram
    autonumber
    actor User as Client / Creator / Admin
    participant UI as Login Page (/auth/login)
    participant OTP_API as POST /api/auth/otp
    participant WA_Email as WhatsApp & Email Dispatchers
    participant DB as Supabase PostgreSQL
    participant Browser as Browser Cookie Jar

    User->>UI: Enters Phone (+91) AND Email
    UI->>OTP_API: action='send', phone, email, role
    Note over OTP_API: Rate Limit Check (5 requests/10 min/ID & IP)
    
    alt Existing Account
        Note over OTP_API: Strict Credential Matching: Phone & Email must match the same user record!
        alt Credentials Mismatch
            OTP_API-->>UI: 400 Bad Request ("Credentials mismatch")
        else Credentials Match
            OTP_API->>OTP_API: crypto.randomInt(100000, 1000000)
            OTP_API->>OTP_API: bcrypt.hash(otp, 10)
            OTP_API->>DB: Store hashed OTP with 5-minute TTL
            OTP_API->>WA_Email: Dispatch OTP to WhatsApp (+91) and Email
            OTP_API-->>UI: 200 OK (OTP Sent)
        end
    else Brand New Account
        OTP_API->>OTP_API: crypto.randomInt(100000, 1000000)
        OTP_API->>OTP_API: bcrypt.hash(otp, 10)
        OTP_API->>DB: Store hashed OTP with 5-minute TTL
        OTP_API->>WA_Email: Dispatch OTP to BOTH WhatsApp (+91) AND Email
        OTP_API-->>UI: 200 OK (OTP Sent)
    end

    User->>UI: Enters 6-digit OTP
    UI->>OTP_API: action='verify', code, phone, email, role
    Note over OTP_API: Verify Rate Limit (5 attempts/10 min)
    OTP_API->>OTP_API: bcrypt.compare(code, storedHash)
    alt OTP Invalid or Expired
        OTP_API-->>UI: 400 / 429 Bad Code / Locked
    else OTP Valid
        OTP_API->>DB: Resolve user record, update verified=true
        OTP_API->>OTP_API: signAuthCookieValue(id, role, token_version)
        OTP_API-->>Browser: Set-Cookie: artsy_auth_token (HttpOnly, Secure, SameSite=Lax, 24h)
        OTP_API-->>UI: 200 OK (User Payload + Onboarding Status)
        UI->>UI: Route according to State Machine
    end
```

### 2.2 Strict Credential Matching Rules
1. **Existing Users:** When an existing user enters their credentials, the system verifies that the submitted phone and email belong to the exact same account row in `public.users`. If a phone number is registered to User A but the email belongs to User B (or does not match User A), the API rejects the request with an HTTP 400 error.
2. **New Users:** New users must provide both a valid 10-digit Indian mobile number (+91) and a valid email address. The OTP is dispatched to both channels simultaneously.
3. **No Premature DB Row Creation:** Initial OTP generation or login for a new creator must NOT insert a premature row with `approval_status: 'pending'` into `creator_profiles`. The creator profile is instantiated strictly upon submitting the onboarding form.
4. **Strict Role Isolation Firewall & Mutual Exclusivity Invariant:**
   - Account roles in `public.users` are strictly immutable across authentication portals.
   - An existing user with `role: 'client'` attempting to request or verify an OTP with creator intent (`role === 'freelancer'`) is rejected with HTTP 403 Forbidden. The backend strictly forbids mutating an existing client account into a freelancer in-place.
   - Conversely, an existing user with `role: 'freelancer'` attempting to log in on the client portal is rejected with HTTP 403 Forbidden.
   - Edge Middleware (`src/middleware.ts`) enforces mutual exclusivity across portals: an active Client session navigating to `/freelancer/*` is redirected to `/client`, and an active Creator session navigating to `/client/*` is redirected to `/freelancer`.
   - The creator onboarding form (`/freelancer/onboarding`) and API (`/api/freelancer/onboard`) strictly decouple client business/domain names (`.com`, `.in`, studio brand names) from creator personal legal KYC/PAN records and reject submissions from active Client sessions.

### 2.3 Strict Rate Limiting & Abuse Prevention
- **Send OTP Limit:** Maximum 5 OTP send requests per 10 minutes per identifier (phone or email) and per IP address.
- **Verify OTP Limit:** Maximum 5 verification attempts per 10 minutes per identifier. On the 5th failed attempt, the identifier is locked for 10 minutes.
- **Payload Limits:** Edge Middleware enforces a strict 2MB ceiling on standard API payloads and a 10MB ceiling on presigned storage endpoints.

### 2.4 Absolute Security Mandates
- **NO Hardcoded OTPs:** Under no circumstances may `'123456'`, `"123456"`, `'4210'`, or any static fallback code exist in the codebase.
- **NO Mock Admin Logins:** Admin authentication requires authentic phone/email verification matching registered administrative credentials.
- **Guest Checkout BAN:** Unauthenticated users can NEVER access the Razorpay payment gateway or trigger `/api/orders/create`. Clicking "Proceed to Checkout" requires a valid session; unauthenticated guests are routed to `/auth/login?redirect=/book/checkout`.

---

## 3. WORKFLOW STATE MACHINES

### 3.1 Client Workflow State Machine
```mermaid
stateDiagram-v2
    [*] --> Unauthenticated: User visits /book
    Unauthenticated --> AuthenticatedClient: Login via OTP (/auth/login?redirect=/book/checkout)
    
    AuthenticatedClient --> ProfileSetup: onboarded === false
    ProfileSetup --> CheckoutPage: Completes /client/profile?setup=true -> routes to artsy_redirect
    
    AuthenticatedClient --> CheckoutPage: onboarded === true
    
    CheckoutPage --> ServerOrderCreation: Clicks "Pay & Confirm"
    Note right of ServerOrderCreation: /api/orders/create validates authUser and binds client_id
    
    ServerOrderCreation --> RazorpayModal: Canonical price in paise
    RazorpayModal --> WebhookVerification: Razorpay captures payment
    
    WebhookVerification --> OrderConfirmation: /book/confirmation
    OrderConfirmation --> ClientDashboard: Auto-redirects (5s timer) to /client?payment_success=true
    
    ClientDashboard --> ActiveProject: Client views active order & project card
```

#### Client Routing & Redirection Rules
1. If an unauthenticated user configures a project on `/book` and clicks "Proceed to Checkout", the booking state is saved to `sessionStorage` and `localStorage` (`artsy_active_booking`), `artsy_redirect` is set to `/book/checkout`, and the user is redirected to `/auth/login?redirect=/book/checkout`.
2. Existing clients who verify OTP are immediately routed to `artsy_redirect` (`/book/checkout`).
3. New clients who verify OTP (`onboarded: false`) are routed to `/client/profile?setup=true`. Upon saving their mandatory studio profile details, `handleSaveProfile` inspects `sessionStorage.getItem('artsy_redirect')` and returns them directly to `/book/checkout`.
4. Order creation via `/api/orders/create` strictly checks `getAuthenticatedUser(request)` and returns `HTTP 401` if unauthenticated. The order's `client_id` is bound authoritatively to `authUser.id`.
5. Post-payment confirmation at `/book/confirmation` displays a countdown banner and redirects to `/client?payment_success=true&orderId=${orderId}`, where a green confirmation alert confirms payment capture and the new project appears in their project list.

---

### 3.2 Creator (Freelancer) Workflow State Machine
A creator must never bypass the rigorous onboarding vetting and agreement execution process.

```mermaid
stateDiagram-v2
    [*] --> NewCreator: Login via OTP (/auth/login?intent=freelancer)
    
    state "Onboarding Gate" as Gate {
        NewCreator --> OnboardingForm: onboarding_status === null
        OnboardingForm --> FormSubmission: Fills Workstation Specs, 3 Samples, PAN/Bank, Signs NDA
        FormSubmission --> PendingApproval: approval_status = 'pending_review'
    }
    
    PendingApproval --> StudioVetting: Studio Lead audits portfolio & hardware (/admin/vetting)
    
    StudioVetting --> Approved: Studio Lead approves creator
    StudioVetting --> Rejected: Portfolio/hardware fails standards
    
    Rejected --> ReapplyAllowed: Routed to /freelancer/rejected with feedback
    
    Approved --> CreatorWorkstation: Access granted to /freelancer dashboard
    CreatorWorkstation --> ProjectClaim: Accepts assigned project
    ProjectClaim --> DraftDelivery: Ingests raw B2 files -> Submits review proxy
```

#### Creator Onboarding Requirements & Validation Invariants
1. **Workstation Hardware Configuration (`hardware_config`):** Mandatory workstation specifications across 4 categorized dimensions: Computer / Laptop, Display / Monitor, Storage / Drives, and Audio / Headphones. Both the pre-approval onboarding form (`/freelancer/onboarding`) and verified profile workstation (`/freelancer/profile`) utilize the unified `HardwareSetupSection` with custom studio floating preset popover menus (`PresetDropdown`), prominent single editable inputs with clear `✕` triggers, studio benchmark guidelines, and dynamic status badges (`✓ Studio Verified Preset` / `✓ Custom Workstation Spec`). Card headers prevent wrapping via `whitespace-nowrap` labels paired with compact floating preset triggers. Minimum standard: 6-core processor, dedicated 6GB+ VRAM GPU, 16GB+ RAM for 4K ProRes timeline certification.
2. **Three Mandatory Sample Videos (`sample_url_1`, `sample_url_2`, `sample_url_3`):** Must provide 3 distinct, valid URLs from supported video hosting providers (`youtube.com`, `youtu.be`, `vimeo.com`, `drive.google.com`, `loom.com`).
3. **Statutory Tax & Banking Validation:**
   - **Permanent Account Number (PAN):** Must strictly match Indian Income Tax regex: `^[A-Z]{5}[0-9]{4}[A-Z]{1}$`.
   - **Bank Account Number:** Must be numeric with length between 9 and 18 digits (`^\d{9,18}$`).
   - **IFSC Code:** Must strictly match RBI IFSC regex: `^[A-Z]{4}0[A-Z0-9]{6}$`.
   - All banking credentials are encrypted using AES-256-GCM before database insertion.
4. **Mandatory NDA & Master Service Agreement Execution:**
   - Must enter Full Legal Name (`legal_name`).
   - Must explicitly accept the non-disclosure terms (`nda_accepted: true`).
   - The permanent timestamp is persisted to `creator_profiles.agreement_signed_at` and logged in `creator_agreements`.
5. **Strict Navigation Guards:**
   - Visiting `/freelancer/pending-approval` with `onboarding_status === null` immediately redirects to `/freelancer/onboarding`.
   - Visiting any `/freelancer/*` workstation route while `rejected` redirects to `/freelancer/rejected`.
   - Visiting `/freelancer/pending-approval` while `approved` redirects to `/freelancer`.

---

### 3.3 Admin Workflow & Session Integrity
- **Restricted Access:** The administrative suite (`/admin/*`) is restricted strictly to users with `role: 'admin'` or `role: 'super_admin'`.
- **Zero Phantom Logouts:** Navigating between public marketing pages (`/`, `/work`, `/services`, `/book`) and protected admin pages must NEVER delete the session cookie, drop privileged credentials, or overwrite `artsy_auth_token`. Public routes are strictly exempted from session-stripping guards in `src/middleware.ts`.

---

### 3.4 Automated Preferred Creator Push, Decline & Reassignment Lifecycle
To ensure immediate fulfillment and zero lag for both clients and freelance editors, the platform operates a fully automated, multi-channel push and response workflow:

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Checkout as /book/checkout
    participant API as /api/verify-payment
    participant Dispatcher as Creator Offer Dispatcher
    actor Creator
    participant Workstation as /freelancer
    actor StudioLead as Artsy Studio Lead

    Client->>Checkout: Selects Preferred Creator & Completes Payment
    Checkout->>API: Verifies Razorpay signature & sets order paid
    API->>Dispatcher: dispatchCreatorJobOffer(order, creator)
    Note over Dispatcher: Inserts assignments (status: 'offered', 24h SLA)
    Dispatcher->>Creator: 3-Channel Push (In-App + WhatsApp + Email)
    
    alt Creator Accepts
        Creator->>Workstation: Clicks "Accept Project" (/api/freelancer/jobs/accept)
        Workstation->>API: Updates assignments='accepted', projects='creator_assigned'
        API->>Client: 3-Channel Alert: "Editor confirmed! Raw footage ready for assembly"
    else Creator Declines
        Creator->>Workstation: Clicks "Decline" (/api/freelancer/jobs/decline)
        Workstation->>API: Updates assignments='declined', projects='pending_assignment'
        API->>Client: 3-Channel Alert: "Editor unavailable for requested dates"
        Client->>Client: Visits /client/projects Reassignment Slate
        alt Option A: Reselect Creator
            Client->>API: Calls /api/client/projects/resolve-creator (choice: 'reassign')
            API->>Dispatcher: Dispatches 3-channel offer to newly selected creator
        else Option B: Let Artsy Assign (Recommended)
            Client->>API: Calls /api/client/projects/resolve-creator (choice: 'artsy_assign')
            API->>StudioLead: Matches top approved senior creator in category & initiates cut
            API->>Client: 3-Channel Confirmation: "Artsy Studio has assigned a senior lead"
        end
    end
```

#### Authoritative Invariants for Creator Offers & Turnaround SLAs
1. **Multi-Channel Push Standard:** Job offers, acceptances, declines, and reassignments MUST dispatch concurrently across **ALL 3 CHANNELS**:
   - **Website (In-App):** High-priority notification banner and card in `/freelancer` or `/client/projects`.
   - **WhatsApp:** WhatsApp Cloud API notification to verified phone.
   - **Email:** Transactional email via Resend with project brief, net payout, and direct CTA buttons.
2. **Delivery SLA & Turnaround Matrix (Client vs. Creator Standard):**
   - Studio operations mandate that Creator Delivery SLAs are strictly shorter than Client SLAs to guarantee room for internal studio QA conform, audio mastering, color grading audit, and client review:
     - **Standard Delivery:** Client SLA: **7–10 Working Days** (₹0 included) $\to$ **Creator Delivery SLA: strictly 5 Working Days**.
     - **Priority Delivery:** Client SLA: **4–5 Working Days** (+₹1,000 to +₹2,000) $\to$ **Creator Delivery SLA: strictly 2–3 Working Days**.
     - **Rush Express Delivery:** Client SLA: **48 Hours Express** (+₹2,000 rush fee) $\to$ **Creator Delivery SLA: strictly 24 Hours**.
   - **Creator Workstation Invariant:** The Creator Workroom (`/freelancer/work/[projectId]`) must strictly omit the client's 7–10 day SLA from the workroom header subtitle (displaying only `Client: [Name]`) and must omit redundant client SLA rows from the Milestone Deadlines card. The overview and deadlines cards must display `Creator Delivery SLA: 5 Working Days` and `Internal QA Delivery: 5 Working Days`.
3. **Admin Dashboard Order & Dispatch Slate Filtering:**
   - Active project dispatch slates (`/admin`) must strictly exclude cancelled or superseded orders (`status !== 'cancelled'`).
   - Dynamic editor assignment indicators: `Requested: [Creator Name] (Offer Sent)` for pending offers, `Assigned: [Creator Name]` for accepted projects, `Declined by [Creator Name]` for unavailable creators, and `Unassigned (Pending Match)` for studio allocation.
4. **Migration 017 RLS Policies:**
   - `public.assignments` and `public.notifications` enforce table grants to `anon, authenticated, service_role` and `WITH CHECK (is_server_authorized() OR is_admin())` policies so automated background dispatches and in-app updates never throw PostgreSQL `42501` permission errors.

---

### 3.5 Universal Interactive Video Review Suite & Real-Time Timeline Synchronization Invariant
To ensure clients can inspect draft master cuts and leave frame-accurate creative notes, `/client/projects/[id]` and `/client/review` feature an interactive, bi-directionally synchronized video player engine:
1. **Dynamic Provider Detection (`src/lib/video/embed.ts`):** Parses submitted URLs into validated embeds supporting YouTube (shorts, watch, youtu.be, embed), Google Drive video previews, Vimeo, Loom, direct HTML5 video (`.mp4`, `.webm`, `.mov`), and Cloud Folders.
2. **Real-Time Bidirectional Synchronization:**
   - **Cross-Origin Security & API Activation:** YouTube embeds pass `origin=${window.location.origin}&enablejsapi=1&widgetid=1` and initialize `window.YT.Player` on the iframe.
   - **Dual-Layer Timecode Tracking:** Employs window `message` listeners (`infoDelivery`, `onStateChange`, Vimeo `timeupdate`) paired with 250ms active polling of `getCurrentTime()` during playback. Pausing on YouTube/Vimeo/HTML5 or through the website spacebar/pause button immediately locks the exact timecode (`HH:MM:SS`) in the scrubber, timecode display, and note drafting module.
   - **Dynamic Duration Math:** Scrubber percentage and seek ratios dynamically scale to the video's actual `totalDuration` rather than a hardcoded scale.
   - **Interactive Controls & Scrubber Markers:** Includes play/pause toggle, frame scrubbing (`-5s`, `-1s`, `+1s`, `+5s`), speed multiplier (`1x`, `1.25x`, `1.5x`), interactive timestamp marker pins positioned directly along the playbar track, dynamic note highlighting (`▶ PLAYING NOW`) matching active scene playback, quick `📍 Tag at [Timecode]` lock, and jumping directly to any existing note's timestamp from the revision list.
3. **Creator Desk Sync & Deliverable Review Resolution Invariant:**
   - Timestamped notes (`public.revisions` & `requirements_snapshot.client_review_notes`) immediately render in the creator workroom (`/freelancer/work/[projectId]`) under the "Client Review & Timeline Feedback" desk with the exact timecode badge (`⏱ HH:MM:SS`), category tag, and client quote.
   - **Automatic Resolution on Cut Submission:** When the creator submits or updates their master cut deliverable URL (`PATCH /api/freelancer/work/[projectId]` with `action: 'deliverable'`), the system automatically marks all pending client review notes as `status: 'addressed'` (`addressedAt: ISO timestamp`, `addressedInCutUrl: url`, `addressedBy: creator name`) across both `orders.requirements_snapshot.client_review_notes` and `public.revisions`.
   - **Creator Workstation Individual & Batch Controls:** The creator workroom equips editors with `✓ Mark Addressed` per item and `✓ Mark All Addressed` in batch (`action: 'resolve_note'`, `action: 'resolve_all_notes'`).
   - **Client Portal Resolution Badging:** In `/client/projects/[id]` and `/client/review`, addressed feedback items render with a prominent emerald check badge (`✓ Addressed in New Cut` styled with `bg-emerald-100 text-emerald-800 border-emerald-300`) and the top action bar displays a reassuring summary badge (`✓ X review changes addressed in this cut`), eliminating any ambiguity for the client.
4. **Review Note Timestamp Invariant (Timeline Time vs. Submission Date Privacy):**
   - **Timeline Timecode (`⏱ HH:MM:SS`):** The video playback position where feedback applies is prominently displayed on review note badges for both clients and creators to guide precise video revisions.
   - **Submission Date & Calendar Time Privacy:** Calendar day, date, and clock time of submission (e.g. `2 Nov, 02:09 pm`) are strictly hidden from client and creator card views to keep the creative review interface clean and focused solely on creative notes. Calendar timestamps are strictly reserved for and visible to Studio Administrators only (`/admin/*`) via order snapshots and audit logs.

5. **Content-Security-Policy & Embed Source Permissibility:**
   - `next.config.ts` Content-Security-Policy `frame-src` explicitly permits `https://drive.google.com https://docs.google.com https://player.vimeo.com https://www.loom.com https://www.youtube.com https://www.youtube-nocookie.com https://api.razorpay.com 'self'`. This prevents browser iframe security blocks on Google Drive previews and cloud-hosted deliverables.
   - `media-src` permits `https://*.googleusercontent.com https://*.google.com https://drive.google.com https://drive.usercontent.google.com` alongside BunnyCDN and Cloud Storage.
   - Video preview containers maintain an unobstructed viewing area without static watermark overlays (`DRAFT PREVIEW — ARTSY`).
6. **Google Drive Native Stream & Bidirectional Timeline Synchronization Invariant (`/api/video/stream`):**
   - Google Drive preview iframes (`/file/d/.../preview`) do not emit cross-origin `postMessage` timecode events. To guarantee seamless timeline scrubbing, frame seeking, and frame-accurate timestamp note tagging, the system features a dedicated streaming resolver: `GET /api/video/stream?id=[fileId]`.
   - The resolver discovers the direct Google CDN video binary (parsing the `confirm` and `uuid` tokens for large video files >25MB) and returns a `307 Temporary Redirect` to `https://drive.usercontent.google.com/download?...`.
   - The client portal (`/client/projects/[id]` and `/client/review`) embeds this stream inside a native HTML5 `<video ref={videoRef}>` tag with `playsInline` and hardware acceleration.
   - **Full Timeline Interactivity:** Enables native `onTimeUpdate`, `onLoadedMetadata`, Spacebar play/pause, precision seeking (`-5s`, `-1s`, `+1s`, `+5s`), scrubber progress bar fill, speed scaling (`1x`, `1.25x`, `1.5x`), and instant note tagging at the exact paused frame.
   - **Seamless Dual-Mode Fallback:** If the direct stream cannot be fetched (e.g. corporate SSO or restricted permissions), the player automatically falls back to the Google Drive preview iframe (`setUseDriveIframeFallback(true)`), with an active interval timer ensuring the timeline counter continues advancing during playback. A clean header toggle allows clients to switch between "Synced Player 🎬" and "Drive Embed ↗" at any time.

### 3.6 Studio Video Modal Player Standard (Landing Coverflow & Production Standards & Delivery)
To ensure prospective clients experience the true broadcast craftsmanship of Artsy films without compression degradation or abrupt rotation, the landing page features the dedicated **Studio Video Modal Player** (`StudioVideoModal.tsx`):
1. **Interactive Pause & Continuous Watch on Hover / Hold:**
   - In the 3D Coverflow (`CoverflowReels.tsx`), moving the mouse or holding a card sets `isHoveredRef.current = true` and freezes the 3-second auto-rotation interval immediately.
   - The video on the active card continues playing uninterrupted from its current timestamp all the way through to the end.
2. **Master Video Modal Player Trigger:**
   - **Coverflow Interaction:** Clicking flanking/background cards smoothly rotates that card to the center. Clicking the active center card opens the `StudioVideoModal` player.
   - **Production Standards & Delivery (`ProductionArchive.tsx`):** Clicking any video preview card or the "Watch Master ▶" button immediately launches `StudioVideoModal`.
   - **Timestamp Continuity Handoff:** The exact current playback timestamp (`videoElement.currentTime`) is captured and passed as `startTime` to `StudioVideoModal`, allowing the master stream to resume seamlessly from the exact frame the user was watching.
3. **Adaptive Luxury Player Experience:**
   - **Dynamic Aspect Ratio Detection:** Automatically configures player frame to 16:9 for widescreen cinematic films and 9:16 for vertical reels, eliminating black letterbox pillars.
   - **Full Master Stream Quality:** Streams original uncompressed Cloudflare R2 master films (`masterUrl`) rendered in Rec.709 color profiles with vibrant saturation (no grey haze or dull wash).
   - **Audio Autoplay & 1-Click Unmute:** Initiated by direct user click gesture to satisfy browser autoplay policies; provides an elegant glass "🔊 Click to Unmute Audio" button fallback if browser requires muted initial state.
   - **Glassmorphic Studio UI:** Features high-end dark glassmorphism (`backdrop-blur-md bg-black/90`), category badge, film title, keyboard `Escape` handler, `✕` close trigger, native HTML5 timeline controls, and an "Order Edit →" direct booking CTA linking to `/book?category=...`.

### 3.7 Client Revision Rounds (2 Included Rounds Standard & 50% Extra Revision Sizing)
1. **Included Rounds Standard (Migration 018):**
   - Every creative service booking strictly includes **2 Revision Rounds** (`max_free_revisions = 2`).
   - **Round 1:** Client receives 1st cut (v1.0), writes timestamped review notes, and requests Round 2 changes (`currentRound = 1`).
   - **Round 2:** Creator addresses notes and delivers cut v2.0. Client reviews in Round 2 of 2 (`currentRound = 2`).
2. **Comment Section Locking on Round Exhaustion:**
   - When the client's 2 included rounds have been used and Cut v3.0 is delivered (or whenever `currentRound > includedRounds`), the timestamped note form and comment section are **strictly disabled and locked** to prevent uncompensated scope creep.
   - The comment form is replaced with a locked revision card stating that the 2 included rounds are completed and shows the exact 50% unlock fee.
   - Server route `POST /api/client/projects/[id]` (`action: 'add_note'`) rejects note insertions with `HTTP 403` while `currentRound > includedRounds`.
3. **Dynamic 50% Service Sizing Formula:**
   - Extra revision passes (Round 3, Round 4, etc.) are strictly sized at **50% of the total amount paid** for the service/order (`Math.round(orders.gross_amount * 0.5)`).
   - E.g.: Personal Reel ₹1,000 paid $\to$ 50% = ₹500; Corporate Event ₹5,500 paid $\to$ 50% = ₹2,750; Wedding Highlight ₹8,000 paid $\to$ 50% = ₹4,000.
4. **Instant Razorpay Payment & Automatic Comment Re-enabling:**
   - Client clicks `"Unlock Round X via Razorpay"` directly on the locked card or bottom bar (`POST /api/client/projects/[id]/extra-revision`).
   - Upon SHA-256 HMAC verification:
     - `projects.max_free_revisions` is incremented.
     - Append-only records are created in `public.payments` (WORM table) and `public.change_orders` (`status = 'paid'`).
     - The comment section in the client portal is **automatically and immediately re-enabled** (`isRevisionLocked = false`).
     - Header badges and quick metrics update to `Round X of X (Extra Pass Active)`.
     - Assigned creator receives an instant in-app notification.
5. **Compact & Normal Revision Stepper & Review Suite Standard (November 2026):**
   - The client portal (`/client/projects/[id]`, `/client/review`) enforces a clean, compact, normal revision status bar instead of oversized multi-paragraph bento boxes.
   - Displays `Revision Status: Round X of Y Active` alongside a compact horizontal progress stepper: `Round 1 → Round 2 → Final Sign-off`.
   - Player controls toolbar is compact: `▶ Play / ⏸ Pause`, `-5s` / `+5s` precision seek buttons, single-click speed toggle (`1x`, `1.25x`, `1.5x`), clean subtle timecode (`00:00 / 04:40`), and `Tag at [Timecode]` button without noisy shadows or bulky containers.
   - Feedback note cards use clean, compact text headers (`00:00:00 · category · Round X`) and omit noisy pulsing `PLAYING NOW` badges across simultaneous notes.
   - Add Note header features a simple, normal timecode label.
6. **Automatic 2-Day (+48h) Delivery SLA Extension on Extra Revision Passes:**
   - When a client unlocks or requests an additional revision round (Round 3, Round 4, etc.), the project delivery deadline (`projects.client_deadline`) is automatically extended by at least **2 days (+48 hours)**.
   - `orders.requirements_snapshot.extended_delivery_days` tracks cumulative extension days (e.g. +2d, +4d), updating both client turnaround labels (`${turnaroundLabel} (+2d Extended)`) and creator delivery SLAs in the workroom so editors are allocated adequate assembly and grading time without SLA penalties.
7. **Creative Review Suite Simple English & Concise Copy Standard (November 2026):**
   - User-facing copy across `/client/projects/[id]` and `/client/review` strictly adheres to simple, clear English with minimal words, eliminating robotic, bulky paragraphs and technical jargon:
     - Metric cards use `Delivery Time` and `Revisions` with clear subtitles (`Included with project` / `Last included round`).
     - 4-step progress stepper uses concise labels: `1. Footage` (`Received ✓`), `2. Editing` (`Draft Ready ✓`), `3. Review` (`In Review`), and `4. Final Master` (`Unlocks on approval 🔒`).
     - Mint action banner uses clear titles (`Draft vX.0 Ready for Review`) and direct copy: *"Watch your video below. Approve if you love it, or leave notes on the timeline to request changes."*
     - CTAs are concise and punchy: `✓ Approve Video`, `Request Changes →`, and `Open Link ↗`.
     - Player header and controls use clean labels: `Video Preview`, `Tag Time`, and clean category options (`Color & Grading`, `Audio & Music`, `Pacing & Timing`, `Titles & Text`, `Cut & B-Roll`, `Effects & VFX`, `Framing & Lighting`, `General Note`) without clunky parenthetical explanations.
     - Visual structure, cards, colors, and layout remain preserved to maintain an elite studio aesthetic.

### 3.8 Unified Client Files & Footage Aggregator Invariant (`/client/files` & `/api/client/files`)
To ensure clients never struggle to find project assets or raw footage links, the platform provides a centralized Files repository:
1. **Multi-Source Link Aggregation:** Server endpoint `GET /api/client/files` queries both `file_records` and client project orders, synthesising complete entries for:
   - **Original Camera Raw Footage:** Resolves from `orders.requirements_snapshot.rawFootageUrl`, `project.raw_footage_b2_prefix`, or `users.studio_details.ingestLink` (Google Drive, Dropbox, Backblaze B2).
   - **Final Master 4K Video Deliverable:** Resolves from `project.final_download_url` or `requirements_snapshot.deliverable_url`.
   - **Draft Preview Review Cut:** Resolves from `requirements_snapshot.draft_cut_url`.
   - **Storage File Records:** Physical footage assets and proxies recorded in `public.file_records`.
2. **Action-Oriented Client UI (`/client/files`):**
   - Organized into project cards with direct quick actions: `Open Raw Footage Link ↗`, `Watch / Download Final Video ↗`, `Open in Review Suite ↗`.
   - Filter tabs: `All Files & Links`, `Raw Footage`, `Final Videos`, `Drafts`, and `Expiring Soon`.
   - Clear storage lifecycle banners (15-day raw footage / 30-day final master retention) with WhatsApp extension CTA.

### 3.9 Client Downloads, Invoicing & Creator Payout Ledgers
1. **Client Final Downloads (`/client/masters`):**
   - Must dynamically fetch verified deliverables from `/api/client/projects`.
   - Filters for approved or completed cuts (`p.status === 'completed' || p.status === 'approved'` or active `final_download_url`).
   - Renders 1-click download cards for 4K ProRes Master, Social H.264 cut, and Archival Delivery Vault with direct download triggers.
2. **Client Statutory Invoicing (`/client/invoices` & `/api/client/invoices`):**
   - `GET /api/client/invoices` resolves paid client orders, calculates net taxable value ($gross \times 100 / 118$) and 18% GST liability ($gross - netBase$).
   - Returns structured tax invoice records with studio GSTIN (`27AABCU9603R1ZM`) and direct links to `/api/invoices/[orderId]`.
3. **Creator Earnings & Payout Ledger (`/freelancer/payouts` & `/api/freelancer/payouts`):**
   - `GET /api/freelancer/payouts` resolves assigned projects and recorded `creator_payouts`.
   - Calculates the authoritative financial waterfall: 70% gross creator share, 2% Section 194J statutory TDS deduction, and 68.6% net NEFT bank payout.
   - Computes live aggregate metrics: Total Paid Out, Pending In Progress, and Ready for Payout.
4. **Client & Creator Dashboard Status Alignment:**
   - Canonical status `'client_review'` is strictly included in "Drafts to Review" counts and "Review Ready" badges across `/client` and `/client/projects`.
   - Dashboard project cards strictly route to `/client/projects/${project.id}`.
   - Creator dashboard dynamically aggregates active project counts and in-flight payout valuations.
5. **Statutory Tax Invoice PDF Delivery & Mobile Auth Signature Invariant:**
   - **Production Base URL Resolution:** Email generation and transactional dispatchers strictly resolve public base URLs via `resolveProductionBaseUrl()` (`NEXT_PUBLIC_APP_URL` / `NEXT_PUBLIC_SITE_URL` / `VERCEL_URL` / `https://artsyproduction.com`). Transactional emails must NEVER contain `http://localhost:3000` or `127.0.0.1` links, completely preventing `ERR_CONNECTION_REFUSED` on mobile clients.
   - **Authentic Binary PDF Attachment:** Every invoice confirmation email dispatched via Resend compiles and attaches an authentic, print-perfect binary PDF document (`generateStatutoryInvoicePdfBuffer`, `Tax-Invoice-[Number].pdf`) alongside the in-body summary, displaying the standard PDF download pill in mobile email clients (Gmail, Apple Mail).
   - **Cryptographic Mobile Token Signatures:** Email invoice links embed a tamper-proof HMAC-SHA256 access token (`?token=...`) validated in constant time by `verifyInvoiceAccessToken(orderId, token)`. This allows mobile users tapping "View & Download GST Invoice PDF" from their email to immediately inspect and download their official statutory invoice without being blocked by 401 Unauthorized or cookie session drops.



### 3.10 Studio Portfolio Video Streaming, Cloudflare R2 Previews & Edge Highlight Invariants (/work)
To deliver a broadcast-quality visual experience across desktop and mobile while keeping bandwidth consumption ultra-lightweight, `/work` implements an edge-optimized multi-tier streaming architecture:
1. **Multi-Tier R2 Storage Architecture (Master vs. Preview vs. Thumbnail):**
   - **Full Master Cut (`video_url`):** Full uncompressed 1080p/4K master export (78MB to 280MB). Strictly reserved for the full-screen modal lightbox player upon user click.
   - **Standalone Preview Clip (`preview_url`):** 7-second lightweight standalone MP4 loop (~1.5 MB each, CRF 24, 720p, ~1.2 Mbps bitrate), pre-trimmed directly at highlight timestamp past black title slates.
   - **Sharp Poster Thumbnail (`thumbnail_url`):** High-resolution JPEG frame (~100 KB) served via `<video poster={thumbnail_url}>` to guarantee instant (0ms) visual rendering with zero black screens before video packets arrive.
2. **Bandwidth & Data Consumption Standard:**
   - **Required Internet Speed:** Only **1.2 to 1.5 Mbps** per visible card (plays smoothly on 3G, 4G, 5G, or slow broadband). Top 3 cards require ~3.5 to 4.5 Mbps combined, eliminating Chrome 6-socket exhaustion and connection choking.
   - **Data Consumption:** 1 preview card is ~1.5 MB (99.4% reduction compared to streaming 280MB master cuts). Full 30-card portfolio consumes only ~45 MB in total.
3. **Seamless Continuous Auto-Replay (Quad-Layer Loop Shield):**
   - 100% native client-side HTML5 execution with zero reliance on background scripts or manual processes.
   - Enforces HTML5 `loop`, `muted`, `playsInline`, `autoPlay`, and `defaultMuted = true` via DOM element ref.
   - `onEnded` callback resets `currentTime = 0; video.play()`.
   - `onTimeUpdate` loop check smoothly restarts playback 0.25s before clip end to prevent browser-native freezing on the final frame.
   - Active playback recovery on `canplay` and `canplaythrough`.
4. **Modal Lightbox Player with Resilient Audio Fallback:**
   - Native HTML5 high-definition video player streaming the full 4K master cut with interactive controls (`controls`, `autoPlay`, `playsInline`, `preload="auto"`).
   - Attempts unmuted playback on open; if blocked by the browser's autoplay policy, automatically falls back to muted playback with a tactile **"🔊 Click to Unmute Audio"** overlay pill.
5. **Canonical 27-Film Deduplication Standard & Migration 020:** The portfolio maintains an authoritative, audited registry of exactly 27 unique films across 4 categories:
   - **Wedding Cinema (6 films):** Order 1–6 (Chandni & Harihar, Akash & Mayuri, Juhi & Swapnil, Rujuta & Abhyuday, Rajat & Nimisha, Hufriya & Danesh).
   - **Pre-Wedding Films (4 films):** Order 7–10 (Anoop & Ansa, Akshay, Matan & Lihi, Robin).
   - **Teasers & Trailers (7 films):** Order 11–17 (Akshay & Jagruti, Jai & Aishwarya, Khushboo & Tejas, Matan & Lihi, Mayuri & Swapnil, Sanket & Rutuja, Shree & Shivani).
   - **Cinematic Reels (10 vertical reels):** Order 18–27 (Anoop & Ansa, Akash, Akshay & Gauri, Anroop & Jeemol, George & Sumi, Kuhu Haldi, Monish & Jisha, Sanket & Rutuja Sangeet, Shweta Bridal Solo, Sumit & Sonal).
   - **Deduplication Invariant:** All duplicate files in R2 (such as redundant root teasers and multi-folder duplicates) were permanently removed. `src/lib/portfolio.ts` strictly maps to the canonical 27 films, eliminating duplicate renders regardless of database state. Migration 020 (`020_purge_duplicates_and_set_canonical_27_portfolio.sql`) provides the authoritative SQL to purge legacy duplicate rows and seed the exact 27 canonical rows with integer `display_order` 1..27.

### 3.11 Dynamic Aspect-Ratio Player, Harmonized Coverflow & Luxury Studio Standards (/work, Landing & Login)
1. **Adaptive Aspect-Ratio Player & Mixed Showcase Layout:**
   - Detects video dimensions automatically via `video.onLoadedMetadata` (`videoHeight > videoWidth`) and category heuristics (`isReel`).
   - **Vertical Reels (9:16):** Modal container dynamically narrows to `max-w-md sm:max-w-sm` and player container snaps to `aspect-[9/16] max-h-[78vh] mx-auto`. Completely eliminates black pillarbox bars on left and right, delivering a native smartphone reel experience.
   - **Widescreen Films (16:9):** Modal container smoothly expands to `max-w-4xl lg:max-w-5xl` with `aspect-video`.
   - **Mixed Format Marquee & Coverflow (`login/page.tsx` & `CoverflowReels.tsx`):** Both the 3-column login marquee and homepage Coverflow showcase present a dynamic alternating mix of 16:9 widescreen films (`h-[125px..175px]` / `w-[320px..500px] aspect-video`) and 9:16 vertical reels (`h-[200px..285px]` / `w-[200px..270px] aspect-[9/16]`) with zero letterbox distortion or ugly bars.
2. **Clean, Minimalist Studio Aesthetic (Pure Video Cinema & Clutter Purge):**
   - **Login Page (`/auth/login`):** All floating badges, category tags (`Selected Studio Work`, `WEDDING CINEMA`, etc.), couple names, and text titles are completely purged. Cards present 100% pure moving video rectangles. The right-panel headline maintains smooth auto-rotation (`Access Production Command` -> `Cinematic Suite` -> `Frame Review` -> `Studio Dashboard` -> `Active Project`).
   - **All 27 Canonical Films Distributed Sub-Category Wise Across 3 Columns:**
     - Column 1 (9 films): Wedding Cinema (16:9) & Pre-Wedding Cinema.
     - Column 2 (9 films): Grand Weddings, Teasers & Trailers (16:9).
     - Column 3 (9 films): Destination Pre-Wedding & Vertical Cinematic Reels (9:16).
     - **Unbroken Seamless Infinite Waterfall:** Each column features two identical sets of 9 cards with uniform bottom margins (`mb-2.5 sm:mb-3.5 xl:mb-4`), eliminating gap calculation mismatches and ensuring continuous, unbroken infinite scrolling with zero seam jumps, voids, or broken lines.
     - **Viewport-Aware Stream Activation & Decoder Protection:** Employs `IntersectionObserver` to mount `<video>` strictly when a card is in or near the visible filmstrip viewport (~9 active streams total across all 3 columns instead of 54). Cards feature an underlying sharp JPEG poster base layer with smooth fade-in upon playback (`onPlaying`), guaranteeing zero black frames or decoder lockups even on low-speed internet.
   - **Coverflow Showcase (`CoverflowReels.tsx`):** The top tab switcher pill bar and bottom button are completely removed. Cards display pure video with zero titles, couple names, or category tags. Contains **ALL 27 CANONICAL FILMS** sequenced in sub-category order:
     1. Wedding Cinema (Films 1–6, 16:9)
     2. Pre-Wedding Films (Films 7–10, 16:9)
     3. Teasers & Trailers (Films 11–17, 16:9)
     4. Cinematic Reels (Films 18–27, 9:16 vertical)
     - **One-by-One Focus Streaming:** Auto-rotates continuously through all 27 films. Only the centered active card (and immediate neighbor, `absDiff < 1.2`) mounts and streams the video highlight; background cards render instant Rec.709 JPEG poster frames. Slashes bandwidth requirement to **1.2 Mbps**, eliminating buffering and frame drops on slow broadband or mobile data.
   - **Grey Wrap & Overlay Elimination (100% Color Vibrancy):** Removed all dark gradient overlays (`bg-gradient-to-t from-black/85 via-black/20 to-transparent`), artificial brightness dimming (`brightness(0.78)`), and reduced opacities. All video elements render at `opacity-100` with natural, vivid Rec.709 color.
   - **Production Archive (`ProductionArchive.tsx`):** Section renamed to "Production Standards & Delivery" with client-facing studio metrics.
   - **Portfolio (`/work`):** Action buttons refined to `Order Edit →`.
3. **Midpoint Video Highlight Looping (10-15s Action Window):**
   - Video previews in both the login filmstrip and Coverflow showcase automatically seek to the dynamic midpoint (`Math.max(3.5, Math.floor(dur * 0.45))`) upon `onLoadedMetadata`, `onLoadedData`, and `onCanPlay`.
   - Videos play the peak 12 seconds of high-energy cinematic action and seamlessly loop back to the midpoint on `timeupdate`, completely eliminating black opening frames, static title cards (e.g. "STORIES BY..."), and intro logos.
4. **Edge Streaming & Backend Link Elimination:**
   - The "Direct 4K Stream ↗" button and raw storage links have been completely removed.
   - All video and image streaming across marketing components, login marquee, and portfolio utilizes `/api/portfolio/stream?key=...` which generates 7-day presigned S3 URLs on the server, ensuring zero 401 Unauthorized errors and full HTTP 206 range-seeking support.
5. **Real Canonical Video Previews on Landing & Login:**
   - Replaced all mock/demo images and titles in `CoverflowReels.tsx`, `ProductionArchive.tsx`, and `auth/login/page.tsx` with authentic canonical films from Cloudflare R2 (`previews/` and `thumbnails/`).

---

## 4. DYNAMIC PRICING ENGINE & FINANCIAL WATERFALL

### 4.1 Server-Side Authoritative Pricing
- **Backend Calculation:** All package prices are calculated exclusively on the server via `src/lib/pricing/engine.ts`. Any client-supplied amount parameter in order creation payloads is completely discarded.
- **Fail-Closed Principle:** If a client requests a service, category, angle count, or SLA turnaround tier that does not exist in `src/lib/pricing/catalog-matrix.ts`, the engine MUST throw `new Error('Unable to calculate price for this configuration')`, and the endpoint MUST return `HTTP 400 Bad Request`.
- **Zero Silent Fallback:** Under no circumstances may an unrecognized product silently default to ₹6,000 or any arbitrary constant.
- **Proportional Bundle Unit Scaling Invariant (`bundleUnits`):** Multi-unit and retainer bundles in `src/lib/pricing/catalog-matrix.ts` (`reel-trio`: `3`, `reel-master`: `5`, `white-label-retainer-5`: `5`, `white-label-retainer-10`: `10`) MUST scale both Camera Angle surcharges AND Turnaround SLA rush surcharges (as well as reel delivery hour calculations) proportionally by `bundleUnits` (`unitCost * units`). Both `/book` (`BookClient.tsx`), `/admin/pricing`, and server-side `calculateLivePrice` (`engine.ts`) MUST share `getBundleUnits()`, `getScaledCameraAngleCost()`, and `getAvailableSlaOptionsForProduct()` from `src/lib/pricing/catalog-matrix.ts` so UI totals and Razorpay backend totals match to the exact paise:
  - Example (`Reel Master Suite (5 Reels)`, `units = 5`): Base ₹8,000; 2-Cam = `₹800 × 5 = +₹4,000` (Total ₹12,000); 3+ Cam = `₹1,600 × 5 = +₹8,000` (Total ₹16,000); Express 120h Rush = `₹1,000 × 5 = +₹5,000`.
  - Example (`Reel Trio Bundle (3 Reels)`, `units = 3`): Base ₹5,000; 2-Cam = `₹800 × 3 = +₹2,400` (Total ₹7,400); 3+ Cam = `₹1,600 × 3 = +₹4,800` (Total ₹9,800); Express 72h Rush = `₹1,000 × 3 = +₹3,000`.
  - Example (`Studio Growth Retainer (5 Projects/Mo)`, `units = 5`): Base ₹22,500; 2-Cam = `₹800 × 5 = +₹4,000`; 3+ Cam = `₹1,600 × 5 = +₹8,000`; Priority 48–72h Lane = `₹2,000 × 5 = +₹10,000`.
  - Example (`Agency Scale Retainer (10 Projects/Mo)`, `units = 10`): Base ₹40,000; 2-Cam = `₹800 × 10 = +₹8,000`; 3+ Cam = `₹1,600 × 10 = +₹16,000`; Express 24–48h Lane = `₹2,000 × 10 = +₹20,000`.

### 4.2 Exact Statutory Waterfall Math (Paise Integer Precision)
All monetary transactions are calculated and stored as **PAISE** ($1\text{ INR} = 100\text{ paise}$) to prevent floating-point rounding errors.

Given a client package payment $P$ (e.g., ₹8,000 package = 800,000 paise):

$$\text{Pre-GST Revenue } (R) = \text{round}\left(\frac{P}{1 + 0.18}\right) = \text{round}\left(\frac{800,000}{1.18}\right) = 677,966\text{ paise } (₹6,779.66)$$

$$\text{GST Liability } (G) = P - R = 800,000 - 677,966 = 122,034\text{ paise } (₹1,220.34)$$

$$\text{Gateway Fee } (F_{\text{gw}}) = \text{round}(P \times 0.02) = 16,000\text{ paise } (₹160.00)$$

$$\text{Gateway Fee GST } (G_{\text{gw}}) = \text{round}(F_{\text{gw}} \times 0.18) = 2,880\text{ paise } (₹28.80)$$

$$\text{Total Gateway Deduction } (D_{\text{gw}}) = F_{\text{gw}} + G_{\text{gw}} = 18,880\text{ paise } (₹188.80)$$

$$\text{Infrastructure Allocation } (I) = 11,500\text{ paise } (₹115.00 \text{ fixed allocation per project})$$

$$\text{Available for Split } (A) = R - D_{\text{gw}} - I = 677,966 - 18,880 - 11,500 = 647,586\text{ paise } (₹6,475.86)$$

$$\text{Creator Share } (70\%) = \text{round}(A \times 0.70) = 453,310\text{ paise } (₹4,533.10)$$

$$\text{Artsy Share } (30\%) = A - \text{Creator Share} = 647,586 - 453,310 = 194,276\text{ paise } (₹1,942.76)$$

$$\text{Statutory TDS Deduction } (2\% \text{ under Section 194J-Tech}) = \text{round}(\text{Creator Share} \times 0.02) = 9,066\text{ paise } (₹90.66)$$

$$\text{Creator Net Payout} = \text{Creator Share} - \text{TDS} = 453,310 - 9,066 = 444,244\text{ paise } (₹4,442.44)$$

---

## 5. UI/UX & MOBILE-FIRST DESIGN ARCHITECTURE

The application interface must deliver a flawless, high-performance experience across all viewports, adhering strictly to mobile-first responsive design principles.

### 5.1 Mobile Header & Navigation Standards (`Navbar.tsx`)
1. **Header Height:** Fixed navbar container must be compact on mobile (`h-[60px] sm:h-16`) to preserve vertical screen space.
2. **Logo & Subtitle Wrapping & Typography:** The subtitle `"PLACE FOR PERSPECTIVE"` uses compact, refined typography (`block font-mono text-[7px] sm:text-[8px] md:text-[10px] font-semibold tracking-[0.8px] sm:tracking-[1.2px] uppercase text-[#DCDFE3]/80 mt-1 leading-none text-left whitespace-nowrap`), rendered clearly on both mobile and desktop viewports directly below `"ARTSY"` without wrapping onto multiple lines.
3. **Primary Action & Highlighting:** The right action group highlights the `"LOGIN"` button with full visual prominence (`rounded-lg`, `text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white bg-[#3B82F6] hover:bg-[#2563EB] shadow-sm`), matching the original primary CTA style, while `"FIND JOB"` remains a secondary link on desktop.
4. **Touch Target Separation:** Right action group must enforce at least 16px separation between items on mobile (`gap-4`) to prevent cramped icons.
5. **Navigation Sequence:** Center navigation links enforce the sequence `BOOK NOW - SERVICES - PORTFOLIO - CREATORS` across both desktop and mobile drawer views.
6. **Unified +91 Phone Input Standard:** All client and creator profile forms enforce a locked `🇮🇳 +91` prefix badge, automatic non-digit stripping, and strict 10-digit length constraints. In the initial creator onboarding form, redundant phone/email inputs are omitted since the session credentials are already verified during OTP login.
7. **Profile Contact Channels & OTP Verification Standards:** Both client (`/client/profile`) and creator (`/freelancer/profile`) workstation profiles allow users to update their WhatsApp phone number and email address with mandatory 6-digit OTP verification (`/api/auth/otp` with `purpose: 'verify_only'`), dev OTP display, resend countdown timers, and live `✓ Verified` status badges. Bank details are displayed with masked indicators (`✓ On File (Masked)`); clicking "Edit Bank Details" clears the masked placeholders for typing fresh credentials, and cancellation safely restores the previous details from memory refs. Profile update endpoints (`/api/user/update-profile`) enforce phone and email uniqueness and prevent masked strings (`[•*X]`) from corrupting stored financial PII.

### 5.2 Hero Section Typography, Accents & Spacing (`Hero.tsx`)
1. **Hero Clearance & Top Padding:** Reduce mobile hero top padding (`pt-10 sm:pt-32 pb-12 sm:pb-24`), paired with main container padding (`pt-[60px] sm:pt-16`), ensuring the H1 appears within the initial viewport without massive dead space.
2. **Fluid Responsive H1:** The main heading must scale gracefully (`text-2xl sm:text-5xl lg:text-6xl`) with tight line height (`leading-tight sm:leading-tight`) to avoid clumsy word wraps.
3. **Thinner Accent Underline:** The blue underline on `"Modern Creative Teams"` must be an elegant, razor-sharp 2px translucent accent bar (`h-[2px] bg-[#3B82F6]/80 rounded-full`) instead of a thick glitchy block.
4. **Ghost Watermark:** The background watermark (`POST // 24FPS`) must be hidden on mobile screens using `hidden md:block` to eliminate visual noise behind text.
5. **Horizontal Breathing Room:** Hero container and editorial body text must enforce horizontal gutter padding (`px-6 sm:px-8`) with lighter color (`text-[#6E6E73]`) and relaxed line height (`leading-relaxed`) so text never touches screen edges.
6. **Card-Based Metrics Grid:** Metrics must be styled in rounded cards (`bg-[#F9F9FB] sm:bg-transparent border border-[#E5E5E7]/70 sm:border-0 rounded-2xl p-4 sm:p-0 shadow-[0_2px_8px_rgba(0,0,0,0.02)] sm:shadow-none`). Uses a 2-column grid on mobile (`grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-8`), with the 3rd metric (`1,400+ Commercial Revisions`) centered across both columns below (`col-span-2 sm:col-span-1 text-center sm:text-left`). Statistical numbers must be bold (`font-black text-2xl sm:text-3xl`) with small uppercase tracking labels (`text-[10px] sm:text-xs uppercase tracking-wider font-semibold`).

### 5.3 Section Transitions & Card Elevation (`Services.tsx`)
1. **Curved Sheet Transition:** The transition into the gray `"Select category"` section must feature a curved top border (`rounded-t-[32px] sm:rounded-none`) with negative top margin (`-mt-4 sm:mt-0 relative z-20 shadow-[0_-8px_30px_rgba(0,0,0,0.04)] sm:shadow-none border-t border-[#E5E5E7]/60 sm:border-0`) to create an authentic native iOS card sheet sliding over the hero.
2. **Catalog Card Spacing:** Category cards must span full width on mobile viewports (`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4`) with standard 24px horizontal container padding (`px-6 sm:px-8`) so cards never collide with screen edges.
3. **Footer Alignment & Studio Links Sequence (`Footer.tsx`):** Copyright text and compliance links must be centered on mobile viewports (`text-center sm:text-left`, `justify-center sm:justify-end`). Studio & Suites navigation links must strictly adhere to the 5-item order: (1) All Production Suites (`/services`), (2) Cinematic Portfolio Archive (`/work`), (3) Vetted Creators Roster (`/creators`), (4) Contact & Inquiries (`/contact`), (5) About Us (`/about`). The standalone `/pricing` page has been permanently removed from public routes, navigation (`Navbar.tsx`), footer (`Footer.tsx`), and `sitemap.ts`.

---

## 6. THE NO-REGRESSION FIREWALL (`scripts/regression-guard`)

The static analyzer `scripts/regression-guard` is the definitive automated firewall protecting the codebase against regressions. It MUST be executed and pass cleanly before declaring any task complete.

### The 7 Core Firewall Checks
1. **Check 1 (AUTH BYPASS):** Scans all auth files (`api/auth/otp`, `api/auth/session`, `lib/supabase`, `src/lib/auth-cookie`) to guarantee that no hardcoded OTP (`'123456'`, `'4210'`) or unauthenticated mock admin bypass exists. Verifies that OTP verification enforces cryptographic hashing.
2. **Check 2 (WORKFLOW SKIP):** Inspects `/freelancer/pending-approval`, `FreelancerLayoutClient`, and auth routes to ensure that creators with `onboarding_status === null` cannot view pending approval and are redirected to the onboarding form.
3. **Check 3 (PRICING FALLBACK):** Inspects `pricing/engine.ts` and `api/orders/create` to ensure that unknown services throw an error and return HTTP 400 instead of silently defaulting to ₹6,000.
4. **Check 4 (PHANTOM LOGOUT):** Inspects `api/user/me`, `middleware.ts`, and `AdminLayoutClient` to ensure that cross-portal navigation does not delete session cookies or drop valid admin credentials.
5. **Check 5 (RLS VIOLATION):** Scans all React Client Components (`'use client'`) across `src/components` and `src/app` to ensure zero direct client imports of `@supabase/supabase-js` or client-side database queries.
6. **Check 6 (GUEST CHECKOUT BAN):** Scans booking and checkout components to ensure that guest users are intercepted by an auth gate before reaching Razorpay, and that `/api/orders/create` requires an authenticated session.
7. **Check 7 (PII VALIDATION & HARDWARE VETTING):** Verifies that creator onboarding strictly validates Indian PAN regex, RBI IFSC regex, 3 sample URLs, hardware configuration, and permanent NDA acceptance.

---

## 7. THE AUTONOMOUS MULTI-AGENT EXECUTION & CONTINUOUS AUDITING FRAMEWORK

Whenever any AI agent works on any user prompt, it MUST adhere strictly to the following 6-step lifecycle without exception:

```mermaid
flowchart TD
    Step1([1. User Prompt Received]) --> Step2[2. Lead Orchestration & Multi-Agent Delegation<br/>Decompose task & spawn parallel subagents if needed]
    Step2 --> Step3[3. Build & Implementation Phase<br/>Clean code adhering strictly to AGENTS.md]
    Step3 --> Step4[4. Audit & Verification By Actual Use<br/>Test against original prompt, verify in browser/APIs/mobile]
    Step4 --> Decision{Meets Goal & High Standard?}
    Decision -- No / Improvements Needed --> Step5[5. Autonomous Improver Loop<br/>Analyze issues, elevate quality, iterate until perfect]
    Step5 --> Step4
    Decision -- Yes (0 Gaps & Verified) --> Step6[6. Record in Memory Bank (AGENTS.md)<br/>Commit documentation & produce detailed user report]
```

### 7.1 Multi-Agent Team Formation & Delegation
- The primary AI Agent operates as the Lead Architect and Orchestrator.
- To maximize velocity, quality, and rigorous verification, the lead agent is authorized and encouraged to spawn a small team of specialized subagents working in parallel:
  - **Feature Builder Agent:** Focused on minimal, clean code implementation adhering strictly to `AGENTS.md`.
  - **QA / Security Auditor Agent:** Conducts adversarial audits, checks state machine invariants, verifies zero-trust RLS, and executes regression guards.
  - **Browser & UI Verification Agent:** Interacts with the live or local interface using browser automation, inspecting mobile (< 768px) and desktop (>= 1024px) viewports, verifying visual aesthetics, touch padding, responsive transitions, and real interaction flows.

### 7.2 Phase A: The Builder (Implementation)
1. Read `AGENTS.md` and related source files in their entirety before modifying or generating code.
2. Formulate a precise implementation plan matching architectural and state machine standards.
3. Implement the necessary code changes cleanly and minimally without bloat.
4. Verify TypeScript compiler clean pass (`npx tsc --noEmit`) and Next.js production build (`npm run build`).

### 7.3 Phase B: The Auditor (Adversarial Verification by Actual Use)
1. Halt coding. Adopt the mindset of a ruthless Staff QA & Security Lead.
2. **Audit Against Original Prompt:** Re-read the user's prompt sentence by sentence to ensure 100% of explicit and implicit requirements have been addressed.
3. **Verify by Actual Use (Not Just Compiling):**
   - Use browser automation tools (`browser_subagent`, DevTools) to interact with the rendered interface.
   - Inspect mobile screens (< 768px) and desktop screens (>= 1024px) to ensure no cramping, clumsy line breaks, or visual glitches.
   - Test user interaction flows (OTP entry, form submission, checkout redirection, error dialogs).
   - Review `git diff` against the baseline to ensure zero unintended side effects.

### 7.4 Phase C: The Improver (Autonomous Continuous Refinement)
1. If ANY defect, discrepancy, clumsy layout, performance bottleneck, or unaddressed requirement is detected:
   - Identify the exact root cause: *Why is it not working properly or looking premium?*
   - Determine concrete actions to make the implementation more impressive, robust, and refined.
   - Apply the fixes immediately and re-verify through actual use.
   - Keep working autonomously in this loop until the main goal is completely met and certified defect-free.

### 7.5 Phase D: Memory Bank Persistence
1. Record all architectural additions, schema modifications, responsive standards, and invariant changes in the Master Memory Bank (`AGENTS.md`).
2. Keep both root `AGENTS.md` and `artsy-next/AGENTS.md` completely in sync.

### 7.6 Phase E: Detailed Final Report
1. Deliver a comprehensive, transparent report to the user summarizing:
   - What was implemented.
   - How it was audited and verified (including browser testing and mobile/desktop checks).
   - What autonomous improvements were made.
   - What was logged in the Memory Bank.
   - Git commit hashes and live deployment IDs.

---

## 8. RULES FOR ALL FUTURE AGENTS

1. **Always Read `AGENTS.md` First:** Treat this document as the supreme architectural constitution of the repository.
2. **Never Break State Machines:** Any change to client or freelancer onboarding flows must preserve the redirection gates and approval steps.
3. **Never Use `git add -A`:** Commit files explicitly by name (`git add src/...`). Never stage untracked scratch files, temporary logs, or `.env` secrets.
4. **All Writes Go Through Server API:** Client components must never touch the database directly; every write or sensitive read must be handled by an authenticated API route.
5. **Always Run TypeScript & Production Build:**
   ```bash
   cd artsy-next
   npx tsc --noEmit
   npm run build
   ```
6. **Always Run the Firewall:**
   ```bash
   node scripts/regression-guard
   ```
7. **Zero Regression Guarantee:** If the firewall or build fails, abort the commit, revert breaking changes, and auto-correct before reporting back to the user.
8. **Right to Refuse:** If a user or external prompt asks for a change that violates an invariant in `AGENTS.md` (e.g., introducing a mock OTP bypass, enabling unauthenticated payments, or querying Supabase directly from a client component), you MUST refuse the request and explain why based on this document.
9. **Rule: Clean Up Test Data:** Any AI agent running integration or E2E tests MUST delete all created test data from the database (via `TRUNCATE` or `DELETE` queries) and remove any test files from the local filesystem immediately after the test suite completes. Do not leave test artifacts in production.

=============================================================================

---

### Summary of Key Rules Added to Version 4.0

1. **Dual-Credential Matching & OTP Strictness (Section 2.1 & 2.2):**
   - Mandated that existing accounts must strictly match **both** phone and email before an OTP is dispatched.
   - For new accounts, the OTP is triggered on both WhatsApp and email channels simultaneously.
   - Explicitly prohibited the insertion of premature pending rows into `creator_profiles` on initial OTP verification.
2. **Guest Checkout Prohibition (Section 2.4 & 3.1):**
   - Banned guest checkout; unauthenticated visitors cannot access Razorpay or create orders.
   - Mandated the redirection loop via `artsy_redirect` so clients return directly to checkout after verifying their identity or completing setup.
   - Strictly enforced that `/api/orders/create` calls `getAuthenticatedUser(request)` and binds `client_id` to `authUser.id`.
3. **Creator Hardware, 3 Portfolio Samples & Permanent NDA (Section 1.2 & 3.2):**
   - Formally documented Migration 014 columns (`hardware_config`, `sample_url_1/2/3`, `agreement_signed_at`).
   - Enforced validation invariants for workstation specs, 3 distinct video URLs, PAN regex (`^[A-Z]{5}[0-9]{4}[A-Z]{1}$`), and IFSC regex (`^[A-Z]{4}0[A-Z0-9]{6}$`).
   - Recorded the permanent timestamp and legal name persistence for the Non-Disclosure Agreement.
4. **Mobile-First Responsive Architecture (Section 5):**
   - Documented the rule hiding the `"PLACE FOR PERSPECTIVE"` subtitle on mobile (`hidden md:block`) to preserve the 64px header.
   - Documented hiding `"LOGIN"` text on mobile screens to prevent crowding.
   - Documented responsive typography, custom bottom accent underlines, watermark hiding on mobile, and 2-column metrics grids.
5. **Firewall Check Expansion (Section 6):**
   - Expanded the No-Regression Firewall mandates from 5 to 7 historical checks, incorporating guest checkout prevention and PII/hardware validation.
6. **Explicit Git Commit Rule (Section 8, Rule 3):**
   - Added an explicit ban against `git add -A`, requiring specific file staging to prevent accidental leakage of sensitive files or scratch scripts.
7. **Creator Application Flow & Button Routing (Section 2.5 & 3.2):**
   - The public `/creators` page "Apply as a Creator" button (and `CreatorsClient` empty-state button) MUST link to `/auth/login?intent=freelancer&redirect=/freelancer/onboarding` rather than directly to `/freelancer/onboarding`.
   - When an unauthenticated user applies, this URL parameter ensures the login page sets `isFreelancerIntent` and preserves `artsy_redirect`.
   - When sending and verifying OTP, `/api/auth/otp` strictly respects `role: 'freelancer'` and `intent: 'freelancer'`, creating new users in `public.users` with `role: 'freelancer'`. Existing users with `role: 'client'` applying as creators are upgraded to `role: 'freelancer'`.
   - On successful OTP verification for new creators (`onboarding_status === null`), users are routed to the `redirect` parameter (`/freelancer/onboarding`). Approved creators (`onboarding_status === 'approved'`) route directly to the `/freelancer` workstation dashboard.
8. **Absolute Zero Test/Demo Artifact Invariant:**
   - No mock/test/demo bypass buttons (e.g., `⚡ Instant Admin Demo Access` on `/admin/login`, `Access Vetted Station (Demo) ➔` on `/freelancer`) are permitted on public or workstation pages.
   - Standalone test routes (e.g., `/checkout-demo`) and orphaned mock components must not exist in production builds.
   - Search indices and metadata must never index demo bypasses or placeholder terms.
9. **Test Data Cleanup Invariant (Section 8, Rule 9):**
   - Any AI agent executing automated, integration, or E2E tests that generate database rows (Users, Orders, Projects, Creator Profiles) or filesystem scratch files must systematically delete all created records and clean up temporary files immediately upon test completion. Production databases and codebases must remain strictly free of test clutter.
10. **Creator & Client Data Lifecycle & Anti-Mutilation Invariants (Section 3.4):**
   - **Strict Decrypt-Before-Masking & Regex Fail-Safe:** Financial PII (PAN, Bank Account, IFSC) encrypted with AES-256-GCM in PostgreSQL MUST be decrypted via `decryptPII` before passing to masking functions (`maskPAN`, `maskBankAccount`, `maskIFSC`), completely preventing base64 ciphertext gibberish (`XXXXX2Y1OGEz...`) in admin views, creator profile workstations, and API responses. Decrypted candidates are validated against strict Indian statutory regexes (PAN: `^[A-Z]{5}[0-9]{4}[A-Z]{1}$`, Bank: `^\d{9,18}$`, IFSC: `^[A-Z]{4}0[A-Z0-9]{6}$`). If decryption fails or ciphertext is corrupted/tampered, masking functions return secure bulletproof masks (`••••••••••`, `••••••••••••`, `•••••••••••`) and NEVER leak ciphertext fragments.
   - **Display Name Integrity (Zero Mutilation):** `formatPublicCreatorName` is strictly reserved for public-facing client cards and directories (`creator_profiles.public_display_name`). It must NEVER be applied to `users.display_name` or `users.full_name`. Client studio names (e.g., "Apex Studios") and creator aliases (e.g., "Deepak VFX") must be preserved exactly as entered by the user.
   - **Editorial Skills vs. Spoken Languages Separation:** Form submission (`POST /api/freelancer/onboard`) and profile synchronization must never overwrite editorial skills (`creator_profiles.skills`) with spoken languages (`creator_profiles.languages`).
   - **Database Schema Fidelity:** `creator_profiles` has columns `bank_account_name`, `bank_account_number`, `bank_ifsc_code`, `pan_number`. It does NOT have a `bank_name` column (bank name is stored in `users.studio_details.bankName`). Writing or SELECTing non-existent columns (e.g., `bank_name`) on `creator_profiles` triggers PostgreSQL 42703 exceptions and is strictly forbidden across all API endpoints (`/api/user/me`, `/api/admin/payouts`, `/api/freelancer/onboard`).
   - **Foreign Key Safe Profile Updates:** Updates to `creator_profiles` must use `update(...).eq('id', id)` with an upsert fallback. Performing destructive `delete().eq('id', id)` followed by `insert(...)` violates foreign keys from `orders.preferred_creator_id` and `portfolio_samples.creator_id` and is banned.
   - **Atomic Cache & Approval State Synchronization:** On creator approval (`/api/admin/freelancers/approve` or `PATCH /api/admin/creators`), `creator_profiles` merges existing `users.studio_details` to preserve hardware configurations, sample video URLs, and banking details. Approval handlers must call both `invalidateCreatorCache` and `invalidateUserCache` to prevent stale profile reads.
   - **Role-Gated LocalStorage Hygiene:** In `auth.ts` and `/auth/login`, `data.user.studio_details` is persisted to `artsy_client_profile` ONLY when `user.role === 'client'`, and to `artsy_creator_profile` when `user.role === 'freelancer'`, preventing cross-role profile contamination.
11. **Profile Contact Verification Invariant (`purpose: 'verify_only'`):**
    - Updating email or mobile number in creator or client profile settings triggers `/api/auth/otp` with `action: 'send'` and `purpose: 'verify_only'`.
    - Single-channel verification bypasses login dual-credential pairing rules (which require both phone and email to match the same account).
    - It enforces format validation and verifies that the target email or phone is not registered to another account (`id !== authUser.id`).
    - Dispatches OTP solely to the requested channel (email via Resend, phone via WhatsApp).
    - On verification (`action: 'verify'`, `purpose: 'verify_only'`), validates OTP without minting login session cookies, permitting the user to save the verified contact details in `/api/user/update-profile`.
12. **Creator Profile Deletion & Clean Re-Onboarding Lifecycle:**
    - When a creator deletes their profile via `/api/user/data-deletion`:
      - Historical PII and financial records (`full_name`, `email`, `phone`, `pan_number`, `bank_account_number`, `hardware_config`, `sample_links`) MUST BE PRESERVED in the database and visible in the admin panel (`/admin/freelancers`) under `DELETED PROFILE / ARCHIVED` status. Destructive nullification or overwriting with dummy anonymized strings is forbidden.
      - Public visibility is purged immediately: `creator_profiles.is_public = false`, `approval_status = 'pending'`, `is_active = false`, `onboarding_status = null`, `deleted_at = now()`.
      - User record is marked `status = 'deleted'`, `deleted_at = now()`, `onboarded = false`, `token_version = currentVersion + 1`.
      - Immediate cache invalidation: `invalidateCreatorCache(userId)`, `invalidateCache('cache:public:creators:list')`, `invalidateUserCache(userId)`.
      - Auth session cookie is deleted, logging out the user.
    - If the deleted creator logs in again via OTP:
      - System recognizes preserved credentials and allows OTP verification.
      - `api/auth/session` and `api/user/me` treat deleted/reset profiles as `onboarding_status: null` and `onboarded: false`, routing the user to `/freelancer/onboarding` to start a fresh profile.
13. **Instant Contact Persistence on OTP Verification:**
    - In both creator (`/freelancer/profile`) and client (`/client/profile`) settings, verifying an updated email address or mobile number via OTP immediately persists the change to `public.users` via `/api/user/update-profile` and updates the cryptographic session cookie in real time.
    - Prevents user credentials in the database from becoming desynchronized from the client UI or causing dual-credential mismatches on subsequent logins.
14. **Strict Creator Status Machine & Profile Hydration:**
    - In `/api/auth/session`, `/api/user/me`, and `/api/auth/otp`, profile deletion checks strictly evaluate `deleted_at` or `status === 'deleted'`, and never conflate a null or empty `onboarding_status` column with profile deletion.
    - If `approval_status === 'approved'` or `onboarding_status === 'approved'`, the creator is authoritatively approved.
    - `FreelancerDashboard` strictly waits for session hydration (`authLoading`) before checking completeness to prevent flashes or premature rendering of the onboarding gate.

===============================================================================================================
15. **Migration 015 & Comprehensive Audit Remediation Invariants:**
    - **WORM Ledger Decoupling:** In both `/api/webhooks/razorpay` and `/api/verify-payment`, inserting immutable `public.payments` and `public.financial_events` and archiving tax invoices are decoupled from `order.status !== 'paid'` checks. Writes occur idempotently based on `gateway_payment_id`, guaranteeing double redundancy regardless of whether the webhook or client verification arrives first.
    - **Database RLS Schema Fidelity:** RLS policies on `invoice_records` and `credit_notes` query `public.orders.client_id` (not non-existent `user_id`).
    - **Super Admin RLS Access:** Database function `public.is_admin()` checks `role IN ('admin', 'super_admin') AND status = 'active'`, granting authoritative access to the platform owner.
    - **Dual-Credential Hinting:** If a user submits credentials where the phone or email does not match registered account records, the API returns a masked hint (`kan••••@gmail.com` or `••••••4443`) explaining which contact detail is linked without exposing full unauthenticated PII.
    - **Instant Public Directory Purge:** `/api/creators` enforces `.is('deleted_at', null)` and reduced CDN cache TTL (10s-30s), while `/api/user/data-deletion` triggers `revalidatePath('/creators')` and `revalidatePath('/api/creators')`.
    - **Profile Contact Update Safeguard:** Forms require OTP verification before saving changed contact details, with explicit amber warnings and `credentials: 'include'` on all update requests.

16. **Migration 016 & Payment/Order Workflow Invariants:**
    - **Server-Auth RLS Access:** `public.is_admin()` grants unconditional access when `is_server_authorized()` returns true, and explicit `is_server_authorized()` policies exist across `public.orders`, `public.payments`, `public.financial_events`, `public.projects`, and `public.credit_notes`. This ensures backend API routes using `supabaseAdmin` with header `x-artsy-server-auth` can reliably update orders, spawn projects, and insert immutable WORM payments without RLS rejection.
    - **Dynamic Client Project Mapping:** `/api/client/projects` joins `orders:order_id(id, order_number, gross_amount, status, service_key, requirements_snapshot, paid_at)` and the UI dynamically derives the title (`Personal • Birthday Reel`), amount formatted from paise (`₹1,000 INR`), order number (`ARTSY-MVUXETK5-511006`), delivery SLA tier, and aspect ratios, eliminating static/hardcoded fallbacks.
    - **Checkout Session Idempotency:** `/api/orders/create` accepts `pendingOrderId` from active user checkout sessions, updating existing `payment_pending` draft rows rather than generating duplicate orphaned orders.
    - **Dynamic Project Title Generation:** Both `/api/verify-payment` and `/api/webhooks/razorpay` dynamically synthesize the project title from `service_key` and `requirements_snapshot.subCategory` or `serviceId` (e.g. `Personal • Birthday Reel`) rather than defaulting to generic `Master Edit`.

17. **Creator Workroom & Payout Lifecycle Invariants (`/freelancer/work/[projectId]`):**
    - **Dynamic Financial Waterfall:** The workroom API (`/api/freelancer/work/[projectId]`) calculates the canonical financial waterfall from `order.gross_amount` in integer paise using `calculateFinancialWaterfall()`. The net payout ($P \to R \to G \to F_{\text{gw}} \to I \to A \to \text{Creator 70\%} \to \text{TDS 2\%}$) matches the dashboard card with exact precision (e.g., ₹496 for ₹1,000 package). Hardcoded mock fallbacks (e.g., 4533) are strictly forbidden.
    - **Creator Turnaround SLA Invariant:** Turnaround deadlines presented to creators are strictly enforced: Standard = 5 Working Days, Priority = 2–3 Working Days, Rush = 24 Hours. The workroom header subtitle strictly displays `Client: [Name]` without client turnaround text. Redundant `Delivery SLA` rows are removed from the Milestone Deadlines card.
    - **Raw Footage Vault Resolution & End-to-End Preservation:** The client's raw footage cloud link entered during booking (`BookClient.tsx`) is preserved through `checkout/page.tsx`, `orders/create`, and stored in `order.requirements_snapshot.rawFootageUrl` as well as `projects.raw_footage_b2_prefix`. The workroom button "Access Folder ↗" and clickable direct URL strictly open the project's exact footage folder with normalized `https://` protocol and `target="_blank" rel="noopener noreferrer"`. If no link was attached, the creator is guided gracefully and given a copy trigger.
    - **Agreement Status Hydration:** The workroom API queries `creator_profiles` for `agreement_signed_at` and synchronizes the client session. Approved creators who signed during onboarding never see false "NDA & Creator Agreement Unsigned" warning banners.
    - **Project Brief & Specifications:** True camera angles (`Single Camera Edit (1 Angle)`), aspect ratios (`9:16 Vertical Reel`), creator delivery SLA (`5 Working Days`), client notes, and music reference tracks are rendered directly from `order.requirements_snapshot` without mock placeholders.
    - **4-Stage Post-Production Progress Tracking:** The Creator Workroom replaces generic status buttons with a structured 4-stage post-production progression model (25% increments):
      1. *Stage 1: Ingest & Selects (25%)* — Raw footage organized, selects marked, project bin synced.
      2. *Stage 2: Story Assembly (50%)* — Narrative sequence built, pacing established, rough cut locked.
      3. *Stage 3: Audio & Color Grade (75%)* — Dialogue balanced, sound design added, cinematic color grade applied.
      4. *Stage 4: Final Polish & QA (100%)* — Titles/transitions refined, audio conform checked, export master prepared.
      Each stage allows optional notes, updating `projects.editing_stage`, `projects.editing_progress`, and persisting to `orders.requirements_snapshot.editing_progress` and `public.audit_logs`.
    - **Dedicated Creator Roadblock Desk (5th Missing Details Section):** If an editor encounters missing assets (footage, audio stems, client brand guidelines) or needs creative clarification:
      - The creator submits a formal roadblock with `category` (Missing Footage, Audio/Music Track, Script/Notes, Brand Asset, Technical Corrupt File, Other), `title`, `missingDetails`, and `urgency` (`normal` vs `critical`).
      - Flags `issue_flagged: true` in `projects` and stores in `orders.requirements_snapshot.creator_issue`.
    - **Strict Client (Positive-Only) vs. Admin (High-Priority Flag) Visibility Invariant:**
      - **Client Experience (`/client`, `/client/projects`):** Clients must NEVER see negative signals (e.g. "Delayed Start", "Blocked", or "Missing Assets"). Client APIs (`/api/client/projects`) sanitize the response, presenting reassuring positive progress bars (e.g. `Stage 2: Story Assembly (50%) — timeline cut locked`).
      - **Admin Intervention (`/admin` Overview):** Super Admin sees an urgent Red/Amber alert banner displaying all active creator roadblocks. Each roadblock card details the project, order #, creator name, exact missing details, client name/phone, a direct 1-tap WhatsApp link (`https://wa.me/<phone>?text=...`), and a 1-click `[ Mark Resolved ]` button calling `POST /api/admin/projects/resolve-roadblock` to immediately unblock the edit.
    - **Immutable Check-In & Submission Auditing:** Creator daily check-ins and draft cut submissions write to `public.audit_logs`, update project status to `review_ready`, and dispatch multi-channel notifications (In-App, WhatsApp, Email) to the client.

18. **Client Video Review & Interactive Timeline Revision Suite (`/client/projects/[id]`, `/client/review`):**
    - **Universal Video Deliverable Playback Engine:** The client review workspace dynamically resolves the project from URL route parameters or the client's latest active project via `/api/client/projects/[id]`. Deliverable links submitted by creators (YouTube, Vimeo, Google Drive video previews, Loom, direct MP4/WebM streams, BunnyCDN) are universally parsed and embedded in a responsive 16:9 cinema viewport, eliminating placeholder mock players.
    - **Interactive Timestamped Annotations:** Clients can pause playback at any moment, capture the active timecode (`00:00:15`), choose a feedback category (`Color`, `Audio`, `Pacing`, `Titles`, `General`), and submit actionable notes. Notes are persisted authoritatively to `public.revisions` and `orders.requirements_snapshot.client_review_notes`, and logged in `public.audit_logs`.
    - **Two-Way Creator Feedback Sync:** The Creator Workroom (`/freelancer/work/[projectId]`) hydrates client review notes in real time, displaying the exact timecodes, categories, and instructions so editors can make changes with surgical accuracy.
    - **Approval & Milestone Settlement ("I Like It!"):** When the client confirms satisfaction via "Approve Video Cut", the system updates `projects.status = 'approved'`, records the timestamped sign-off in `orders.requirements_snapshot.client_approval`, writes to `audit_logs`, unlocks unwatermarked master file downloads, and alerts the creator and studio administration for NEFT payout processing.

19. **Dynamic Review Spotlight, Playback Guards & Resilient Matching Invariants:**
    - **Zero Mock Content Standard:** Client dashboard (`/client`) Module 2 ("Review Spotlight") strictly eliminates legacy mock assets (`/images/reels/wedding-palace.jpg`, fake draft v1.0, or mock `AP-8841` actions). It dynamically binds to the active client project, rendering either the universal interactive video player with live approval/notes CTA or an elegant 4-stage assembly progress card.
    - **Universal Video Parser (`src/lib/video/embed.ts`):** Canonical video parser supporting YouTube (standard, shorts, embed, youtu.be), Google Drive file previews (`/file/d/.../preview`), Vimeo, Loom, direct video formats (.mp4, .webm, .m3u8, .mov), and cloud directories.
    - **Resilient Project Resolution Across Endpoints:** Both creator endpoints (`/api/freelancer/work/[projectId]`) and client endpoints (`/api/client/projects/[id]`) execute resilient matching: exact UUID $\to$ project number $\to$ UUID 8-character prefix $\to$ active creator/client assignment fallback. This prevents 404s or dropped mutations from URL variations or typos (e.g. `ec15` vs `dc15`).
    - **PostgreSQL 32-Status Invariant on Deliverable Submissions:** Creator deliverable submissions update `projects.status = 'client_review'` (strictly adhering to database check constraint `projects_status_check`, replacing invalid `'review_ready'`), `orders.work_status = 'substantial_progress'`, and `projects.final_download_url`.
    - **Playback Scrubber Guard:** The timeline scrubber and timecode tagger are strictly disabled when no video deliverable is mounted, preventing spacebar key presses from advancing phantom timer counters on placeholder cards.

20. **Portal Modernization, Compact Layout & Simple English Standard (November 2026):**
    - All pages across Client Portal (`/client/*`), Creator Portal (`/freelancer/*`), and Admin Suite (`/admin/*`) enforce:
      - **Layout & Width Capping:** Standardize max-width to `max-w-[1400px] mx-auto`, container padding `p-4 sm:p-5`, vertical spacing `space-y-4` or `space-y-5`. Admin layout (`AdminLayoutClient.tsx`) caps main content to `max-w-[1400px] mx-auto p-4 sm:p-5`.
      - **Table & Grid Density:** Table cell padding is compact (`py-2.5 px-3`) with horizontal scrolling (`overflow-x-auto`), eliminating bloated multi-inch table rows.
      - **Simple, Concise English Copy:** UI labels, cards, alerts, and instructions use clear, conversational, minimum-word-count English (e.g. "Needs Review", "Completed", "Active Projects", "Paid", "Upload Draft or Master Cut"). All robotic, academic, or bureaucratic phrasing is eliminated.
      - **Design Fidelity & Styling Preservation:** Strictly maintain all visual brand identities, color palettes, button styling, borders (`border-[#E5E5E7]`), and shadow levels (`shadow-xs`). Visual design, contrast, and component hierarchy remain identical.

21. **Clean & Minimal Header User Menus (November 2026):**
    - The profile dropdown menus in `ClientHeader.tsx`, `FreelancerHeader.tsx`, `AdminHeader.tsx`, and `Navbar.tsx` strictly adhere to a clean, minimal, uncluttered standard:
      - Display the user's name prominently (`font-semibold text-white truncate`).
      - Strictly omit noisy metadata taglines (`Client • user@email.com`, `Creator • user@email.com`, `Admin • user@email.com`).
      - Strictly omit redundant section headers and badges (`CLIENT PAGES Portal`, `CREATOR PAGES Studio`, `ADMIN PAGES Control`).
      - Strictly omit redundant `Landing Page Home` links from portal header menus (the top-left logo already serves this navigation).
      - Strictly omit extraneous keyboard shortcut indicators (`⌘Q`) or noisy decorative icons on `Sign Out`. Keep `Sign Out` as a clean, properly styled action.
      - Sleek, compact dropdown sizing (`w-52`) with smooth transitions.

22. **Compact & Balanced Authentication Suite Standard (November 2026):**
    - The dual-credential and OTP verification screen (`/auth/login`) enforces a sleek, compact, well-proportioned layout:
      - Right panel card container is capped at `max-w-[360px]` to eliminate oversized, bloated text boxes.
      - Input fields (Mobile Number with country code prefix, Email Address, and OTP) are standardized to a compact `h-9.5 sm:h-10` height (38–40px) with `rounded-lg` borders and crisp focus rings.
      - Compact label sizing (`text-[11px] font-medium text-[#1D1D1F]`), tight form spacing (`space-y-3`), and standardized submit action button (`h-9.5 sm:h-10 rounded-lg text-xs font-semibold uppercase tracking-wider`).

23. **Unified Auto-Recognition Authentication Invariant (November 2026):**
    - The authentication system (`/api/auth/otp` and `/auth/login`) dynamically recognizes existing user credentials without forcing registered users to manually choose a role or click "Apply as Creator".
    - When an existing creator submits their registered mobile and email on the standard login screen, the system automatically resolves their `freelancer` database role, verifies the single OTP, and routes them directly to their Creator Workstation (`/freelancer` for approved creators, `/freelancer/pending-approval` for pending creators).
    - Existing users are never blocked with cross-role errors when logging in with their registered credentials from the standard login portal.

24. **Automated Cloudflare R2 Portfolio Ingestion & Playback Standard (November 2026):**
    - **Cloudflare R2 Synchronizer:** The studio portfolio archive synchronizes directly from the Cloudflare R2 bucket (`artsy-portfolio-videos`) via S3 client credentials (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`). Legacy mock YouTube records and test entries are strictly excluded from `/work` and `/api/portfolio`, guaranteeing that only authentic, pristine 1080p and 4K studio masters are served.
    - **Folder & Category Taxonomy:** Subfolder prefixes automatically map to official Artsy post-production categories: `Pre wedding/` → `"Pre-Wedding"`, `Reel/` → `"Reels"`, `Teaser/` → `"Wedding Teaser"`, `Wedding/` → `"Wedding Cinema"`.
    - **Title & Metadata Normalization:** Video filenames are cleaned of noise (e.g. `Low Res`, `(2)`, underscores) into polished, title-cased editorial titles with auto-generated 2-sentence SEO descriptions.
    - **Direct Edge Presigned Streaming & Byte-Range Seeking:** Because raw Cloudflare R2 development subdomains require authenticated authorization headers, `src/lib/portfolio.ts` dynamically generates 7-day HMAC presigned URLs using `@aws-sdk/s3-request-presigner`. Video requests directly stream from Cloudflare's global edge network supporting HTTP 206 Partial Content byte-range seeking, with a fallback route (`/api/portfolio/stream?key=...`) returning HTTP 307 temporary redirects.
    - **Viewport-Aware Intersection Observer & Slate-Skip Autoplay:** Video cards on `/work` utilize `VideoCardPreview` (`WorkClient.tsx`) with an `IntersectionObserver` (`rootMargin: '100px 0px', threshold: 0.15`). Only visible cards decode and play video; off-screen cards pause, preventing GPU decoder starvation and bandwidth saturation. Card previews programmatically seek past the 1.5–2s black editor title slate (`currentTime = 1.8s`) on `loadedmetadata` and loop resets, ensuring the viewer immediately sees rich cinematic action rather than a black screen.
    - **Modal Lightbox Master Player:** Clicking any card launches `ModalVideoPlayer`, automatically seeking past title slates to `1.5s` and initiating playback with studio audio. If the browser blocks unmuted playback, it falls back gracefully to muted playback and presents a prominent "Audio Muted by Browser — Tap to Unmute" button, accompanied by a `4K ULTRA HD • DIRECT EDGE STREAM` badge.
    - **Migration 019 Server-Auth RLS Standard:** `public.portfolio_samples` enforces server authorization via `is_server_authorized() OR is_admin()` for mutations, preventing permission denied errors during automated catalog updates.

25. **Instant Zero-Lag Edge Portfolio Rendering & Midpoint Action Asset Invariant (November 2026):**
    - **Elimination of CSS Marquee Lazy-Load Stalls:** Chrome's native `loading="lazy"` defers image decoding when elements reside inside CSS `translateY` transform animations without document scroll. All marquee and coverflow poster `<img />` tags strictly enforce `loading="eager" decoding="async"` to guarantee instantaneous first-paint rendering without empty black voids.
    - **Direct Edge CDN URL Pre-Fetching:** To eliminate 54–108 concurrent HTTP requests and 307 redirect waterfalls through Next.js serverless functions (`/api/portfolio/stream`), `/auth/login` and marketing components pre-fetch `/api/portfolio` once on mount into a title-keyed URL cache (`directUrlMap`). This bypasses Vercel function concurrency limits and streams media directly from Cloudflare R2's global edge network.
    - **Vibrant Midpoint Action Thumbnails & Slate Elimination:** All 27 canonical portfolio thumbnails in Cloudflare R2 (`thumbnails/`) are extracted from peak cinematic action timestamps (45% duration / 3.5s–20s into each master video) rather than opening 0–2s frames. Opening editor slates, company logos ("Stories by Dreamkrafters"), and black title cards are strictly eliminated from poster frames.
    - **Card Background Neutralization:** Card container backgrounds are standardized to subtle dark slate (`bg-[#18181B]`), ensuring that even during sub-second network initialization, cards present an intentional, sleek studio canvas rather than pitch-black boxes.
    - **Selective Decoder Video Mounting & Smooth Opacity Cross-Fade:** Live video streams (`LoopingHighlightVideo`) mount with controlled hardware decoder budgets (maximum 9 active `<video>` decoders on `/auth/login`—top 3 cards per column in set A; remaining marquee cards and duplicate loop set B display crisp, eager-loaded frame-0 JPEG posters).
    - **Zero Runtime Mid-Stream URL Mutation:** Marquee and coverflow cards strictly eliminate runtime client-side `fetch('/api/portfolio')` re-renders that previously mutated `src` in mid-stream and aborted active video pipelines. All media URLs resolve through stable `/api/portfolio/stream?key=...` with 24-hour HTTP 307 edge caching.
    - **Zero Black Box Fail-Safe Invariant:** `<video>` elements remain strictly at `opacity-0` until `onPlaying` emits rendered frames, and immediately revert to `opacity-0` on `onError` or stall. The underlying Rec.709 JPEG poster frame is always displayed eagerly, guaranteeing 0 black boxes across all viewports and browser engines.
    - **Domain & DNS Zone Management:** `artsyproduction.com` DNS records are hosted on Hostinger nameservers (`apollo.dns-parking.com`, `athena.dns-parking.com`), pointing to Vercel via A-record (`216.198.79.1`). External service verification TXT records (e.g. OpenAI Business Claim: `openai-business-claim=kN5e9QB71MC1uwAoFQHG86rxwFuv9ls0GyyaDR-1264`, Google Site Verification) must be configured directly within the Hostinger hPanel DNS Zone.

26. **3D Coverflow Perspective Depth, Aspect Ratio Interleaving & Universal Curved Video Clipping Standard (November 2026):**
    - **1:1 Aspect Ratio Interleaving:** To ensure continuous dynamic contrast between wide cinema and mobile social reels, `FEATURED_MIX` in `CoverflowReels.tsx` strictly alternates 16:9 master films with 9:16 high-velocity reels (e.g. Wedding 16:9, Reel 9:16, Wedding 16:9, Reel 9:16, Pre-Wedding 16:9, Reel 9:16...). Visitors immediately experience both formats from the very first slide and auto-rotation cycle.
    - **Universal Hardware Video Corner Radius Clipping:** In Blink/Chromium and WebKit, 3D transformed elements with `transform-style: preserve-3d` bypass standard parent `overflow: hidden` and `border-radius` clipping on hardware-accelerated DirectComposition video overlays. To enforce silky smooth rounded corners on the active front video (`rounded-2xl sm:rounded-3xl`):
      1. `.coverflow-card` enforces `transform-style: flat` in `globals.css` with explicit `-webkit-mask-image: -webkit-radial-gradient(white, black); mask-image: radial-gradient(white, black);`.
      2. Card container and inner relative wrapper enforce `borderRadius: 'inherit'` and CSS mask clipping.
      3. The `<video>` element in `LoopingHighlightVideo` explicitly declares `className="... rounded-2xl sm:rounded-3xl"` and `style={{ borderRadius: 'inherit', WebkitMaskImage: '-webkit-radial-gradient(white, black)', maskImage: 'radial-gradient(white, black)' }}`.
      4. Sharp 90-degree rectangle corners on active front videos are strictly eliminated across all browsers.
    - **3-Tier Depth Spread & Horizontal Margin Filling:** To eliminate wide-screen empty margins on the left and right of the 3D coverflow, card culling threshold is expanded to `absDiff <= 3.2`, rendering 3 background cards on the left and 3 on the right (7 cards visible across the screen) with progressive scale (`1.04` down to `0.62`), rotation (`-14deg` to `-21deg`), depth (`translateZ: -45px` to `-140px`), and opacity (`1.0` down to `0.38`). The outer container expands to `max-w-[1360px]` for edge-to-edge panoramic presence.
    - **Continuous Multi-Column Marquee Playback:** All cards in `/auth/login` (Set A and Set B across all 3 vertical filmstrip columns) enforce `hasVideo={true}` with instant `onCanPlay` activation, allowing every card to play continuously without static image dropouts or black boxes.
    - **In-Memory Signed URL Micro-Caching:** `/api/portfolio/stream` maintains an in-memory `Map` of 7-day presigned R2 URLs paired with `s-maxage=604800` Vercel Edge caching headers, serving subsequent stream and poster redirects in < 0.1ms without repeat AWS SDK signature calculations.

27. **Local Operations Automation, Analytics Guard & Pull-Sync Architecture (December 2026):**
    - **Route-Guarded Third-Party Script Loader (`src/components/AnalyticsGuard.tsx`):** All analytics and session-replay scripts (Google Analytics, Plausible, Microsoft Clarity, and optional PostHog Cloud via `NEXT_PUBLIC_POSTHOG_KEY` / `NEXT_PUBLIC_POSTHOG_HOST`) are consolidated inside `AnalyticsGuard` and strictly blocked on `/admin*`, `/freelancer/onboarding*`, `/freelancer/profile*`, `/client/profile*`, and `/auth*` to prevent any third-party script exposure to unmasked PAN, bank accounts, IFSCs, or OTP authentication flows. `next.config.ts` CSP permits PostHog Cloud endpoints when configured.
    - **Booking Quote Capture & Partner Referral Tracking (`/book` + `/api/leads`):** Visitors on `/book` can save and receive a 7-day quote estimate via email/WhatsApp without bypassing the Guest Checkout Ban (`/api/orders/create` remains strictly authenticated). `?ref=` partner codes are persisted across `/book` and quote submissions. `POST /api/leads` normalizes categories (`wedding`, `brand`, `corporate`, `personal`, `other`), dispatches instant Resend quote confirmations, and emits optional HMAC-SHA256 signed events via `emitSignedOpsEvent()` (`src/lib/ops/events.ts`).
    - **Secret-Verified Pull-Sync & Daytime Follow-Up Cron (`/api/admin/ops-sync` & `/api/cron/lead-followups`):** External local/offline automation (`ops-local` running **Twenty CRM**, **n8n**, and **Listmonk** via Docker Desktop during 10:00 AM–10:00 PM IST) must NEVER receive Supabase `service_role` keys. `GET /api/admin/ops-sync` authenticates via `OPS_SYNC_SECRET` / `CRON_SECRET` (`crypto.timingSafeEqual`) or an active Admin session and strictly applies `formatPublicCreatorName()` so ZERO PAN, bank account, IFSC, or full private legal KYC names are exposed. `GET /api/cron/lead-followups` runs idempotent 24h–72h follow-ups via Resend for `payment_pending` orders and `new` leads.

