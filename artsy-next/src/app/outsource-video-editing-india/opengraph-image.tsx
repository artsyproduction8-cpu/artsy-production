import { createOgImage } from '@/lib/seo/og-card';

export const alt = 'Outsource Video Editing to India | Artsy Production';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function Image() {
  return createOgImage({
    title: 'Outsource Video Editing To India',
    subtitle: 'Dedicated white-label wedding & commercial editing studio under NDA.',
    badge: 'STUDIO OUTSOURCING PARTNER',
    category: 'B2B POST-PRODUCTION',
    turnaround: '5–10 Working Days',
    startingPrice: '₹2,000 Trial',
  });
}
