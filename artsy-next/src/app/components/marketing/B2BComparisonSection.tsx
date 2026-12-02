import Link from 'next/link';

const COMPARISON_ROWS = [
  {
    feature: 'Monthly Cost & Overhead',
    inHouse: '₹35,000–₹60,000+ fixed salary + workstation cost',
    freelancer: 'Unpredictable quotes & rush markups',
    artsy: 'Pay per cut from ₹1,500 or ₹5,000/project',
  },
  {
    feature: 'Delivery Timeline SLA',
    inHouse: 'Bottlenecked during peak wedding months',
    freelancer: 'Frequently delayed or unresponsive',
    artsy: 'Guaranteed 48h Reels & 7–10 day Weddings',
  },
  {
    feature: 'Color & Style Match',
    inHouse: 'Depends on single editor skill',
    freelancer: 'Inconsistent look across projects',
    artsy: 'Matched to your LUTs in DaVinci Resolve',
  },
  {
    feature: 'Studio Branding & NDA',
    inHouse: 'Internal team',
    freelancer: 'May reuse clips in public reels',
    artsy: '100% White-Label under signed NDA',
  },
  {
    feature: 'Peak Season Capacity',
    inHouse: '1–2 weddings max per week',
    freelancer: 'Cannot scale on short notice',
    artsy: 'Scale seamlessly across multiple editors',
  },
];

const WORKFLOW_SPECS = [
  'Premiere Pro · DaVinci Resolve · Final Cut',
  'Sony S-Log3 · Canon Log · ARRI',
  '4K ProRes & Web Masters',
];

/**
 * Clean, understated B2B studio comparison & trial offer block
 * designed to convert photography studios and agencies.
 */
export default function B2BComparisonSection() {
  return (
    <section className="w-full py-12 sm:py-16 bg-white border-t border-[#F5F5F7]">
      <div className="max-w-[1200px] mx-auto px-6 sm:px-8">
        {/* Heading */}
        <div className="max-w-2xl mb-8">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.03em] text-[#1D1D1F]">
            Why studios choose Artsy over hiring in-house
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[#86868B] leading-relaxed">
            Keep your editing overhead lean, eliminate seasonal backlogs, and protect your signature look.
          </p>
        </div>

        {/* Desktop: Minimalist Monochrome Comparison Table */}
        <div className="hidden md:block overflow-hidden rounded-2xl border border-[#E5E5E7] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.02)]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5E5E7] bg-[#F9F9FB]">
                <th className="py-4 px-5 text-[11px] font-bold uppercase tracking-wider text-[#86868B] w-[22%]">
                  Comparison
                </th>
                <th className="py-4 px-5 text-xs font-bold text-[#6E6E73] w-[26%]">
                  In-House Editor
                </th>
                <th className="py-4 px-5 text-xs font-bold text-[#6E6E73] w-[25%]">
                  Random Freelancer
                </th>
                <th className="py-4 px-5 text-xs font-extrabold text-[#1D1D1F] bg-[#2563EB]/[0.04] w-[27%]">
                  Artsy Production
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5F5F7] text-xs sm:text-[13px]">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="hover:bg-[#FAFAFC] transition-colors">
                  <td className="py-4 px-5 font-semibold text-[#1D1D1F]">
                    {row.feature}
                  </td>
                  <td className="py-4 px-5 text-[#6E6E73]">
                    {row.inHouse}
                  </td>
                  <td className="py-4 px-5 text-[#6E6E73]">
                    {row.freelancer}
                  </td>
                  <td className="py-4 px-5 font-semibold text-[#1D1D1F] bg-[#2563EB]/[0.04]">
                    <span className="text-[#2563EB] mr-1.5 font-bold">✓</span>
                    {row.artsy}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile: Clean Stacked Comparison Cards (Zero Horizontal Scroll) */}
        <div className="md:hidden space-y-3">
          {COMPARISON_ROWS.map((row) => (
            <div
              key={row.feature}
              className="rounded-2xl border border-[#E5E5E7] bg-white p-4 space-y-2.5 shadow-[0_2px_8px_rgba(0,0,0,0.02)]"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-[#86868B]">
                {row.feature}
              </div>
              <div className="rounded-xl bg-[#2563EB]/[0.05] border border-[#2563EB]/15 px-3.5 py-2.5 text-xs font-semibold text-[#1D1D1F]">
                <span className="text-[#2563EB] mr-1.5 font-bold">✓ Artsy:</span>
                {row.artsy}
              </div>
              <div className="grid grid-cols-1 gap-1 text-[11px] text-[#6E6E73] px-1">
                <div>
                  <span className="font-semibold text-[#1D1D1F]/70">In-House:</span> {row.inHouse}
                </div>
                <div>
                  <span className="font-semibold text-[#1D1D1F]/70">Freelancer:</span> {row.freelancer}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Low-Risk Trial & Software Compatibility Bar */}
        <div className="mt-6 rounded-2xl bg-[#F5F5F7] border border-[#E5E5E7]/70 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="text-xs sm:text-sm font-bold text-[#1D1D1F]">
              First time working with us? Test our quality with a single starter cut.
            </div>
            <p className="text-xs text-[#6E6E73]">
              Start with 1 Instagram Reel (₹1,500) or 1 Wedding Teaser (₹2,000) before sending full wedding projects.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {WORKFLOW_SPECS.map((spec) => (
                <span
                  key={spec}
                  className="text-[11px] font-medium text-[#6E6E73] bg-white border border-[#E5E5E7] px-2.5 py-1 rounded-md"
                >
                  {spec}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/book?category=wedding&sub=teaser-only"
              className="px-5 py-2.5 rounded-xl bg-[#1D1D1F] hover:bg-[#2563EB] text-white text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap"
            >
              Book Teaser Trial (₹2,000) →
            </Link>
            <Link
              href="/book?category=wedding&sub=reel-only"
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAFAFC] border border-[#E5E5E7] text-[#1D1D1F] text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Book 1 Reel (₹1,500)
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
