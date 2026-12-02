import type { Metadata } from 'next';
import Navbar from '../components/marketing/Navbar';
import Footer from '../components/marketing/Footer';
import OutsourceSeoClient from './OutsourceSeoClient';
import {
  breadcrumbSchema,
  serviceSchema,
  faqPageSchema,
  localBusinessSchema,
} from '@/lib/seo/schemas';

export const metadata: Metadata = {
  title: 'Outsource Wedding & Video Editing to India | Artsy Production',
  description:
    'Outsource wedding video editing, Instagram reels, and commercial post-production to India. Senior editors, DaVinci color grading, signed NDA, and 7–10 day delivery.',
  keywords: [
    'outsource video editing india',
    'outsource wedding video editing india',
    'video editing outsourcing india',
    'dedicated wedding video editor india',
    'offshore video post production studio india',
  ],
  alternates: {
    canonical: 'https://artsyproduction.com/outsource-video-editing-india',
  },
  openGraph: {
    title: 'Outsource Wedding & Video Editing to India | Artsy Production',
    description:
      'Reliable remote post-production team in India for photographers, agencies, and studios worldwide. Multi-cam sync, Rec.709 color grading, and NDA confidentiality.',
    url: 'https://artsyproduction.com/outsource-video-editing-india',
    siteName: 'Artsy Production',
    locale: 'en_US',
    type: 'website',
  },
};

const FAQ_ITEMS = [
  {
    question: 'Why do studios outsource video editing to Artsy in India?',
    answer:
      'You avoid full-time payroll costs and seasonal delays while getting a vetted team of editors and colorists who match your style under a strict NDA.',
  },
  {
    question: 'Do you work with international studios in the US, UK, UAE, and Australia?',
    answer:
      'Yes. We support photography studios and agencies globally. Our time zone allows overnight progress so your drafts are ready when you start your day.',
  },
  {
    question: 'Which editing software and camera logs do you support?',
    answer:
      'We edit in Adobe Premiere Pro, DaVinci Resolve, and Final Cut Pro, and handle Sony S-Log3, Canon Log, ARRI LogC4, RED, and DJI drone footage.',
  },
  {
    question: 'How do we send large raw video files safely?',
    answer:
      'You can share a Google Drive, Dropbox, OneDrive, or Frame.io link. We also support high-speed direct cloud uploads with encrypted storage.',
  },
  {
    question: 'Can we test your team with a small project before committing?',
    answer:
      'Yes. Most studios begin with a single 48-hour Instagram Reel (₹1,500) or a Wedding Teaser (₹2,000) to verify our pacing and color grading before sending full weddings.',
  },
  {
    question: 'Are our client videos kept confidential?',
    answer:
      '100%. Every studio order is protected by a Non-Disclosure Agreement. We deliver completely unbranded files so your studio keeps full credit.',
  },
];

export default function OutsourceVideoEditingIndiaPage() {
  const breadcrumbs = breadcrumbSchema([
    { name: 'Home', url: '/' },
    { name: 'Services', url: '/services' },
    { name: 'Outsource Video Editing India', url: '/outsource-video-editing-india' },
  ]);

  const serviceData = serviceSchema({
    name: 'Outsource Video Editing Services in India',
    description:
      'Dedicated remote post-production in India for wedding filmmakers, brands, and creative studios worldwide.',
    category: 'Outsource Video Editing',
    url: '/outsource-video-editing-india',
    price: 5000,
    currency: 'INR',
  });

  const faqData = faqPageSchema(FAQ_ITEMS);
  const businessData = localBusinessSchema();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbs) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceData) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqData) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(businessData) }}
      />

      <div className="min-h-screen bg-white text-[#1D1D1F] flex flex-col font-sans selection:bg-[#3B82F6] selection:text-white w-full max-w-full overflow-x-clip">
        <Navbar />
        <main className="w-full pt-[60px] sm:pt-16 bg-white min-h-screen max-w-full overflow-x-clip flex flex-col">
          <OutsourceSeoClient faqs={FAQ_ITEMS} />
        </main>
        <Footer />
      </div>
    </>
  );
}
