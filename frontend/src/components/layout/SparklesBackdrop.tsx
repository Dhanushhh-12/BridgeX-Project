import { SparklesCore } from '../ui/sparkles'

const SPARKLE_COLORS = ['#242424', '#383838', '#C0C0C0', '#E8E8E8']

export function SparklesBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none print:hidden"
    >
      {/* Monochrome architectural base: 60% White (#FFFFFF) + #F5F5F5 + #E8E8E8 */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 55% at 50% -8%, rgba(255, 255, 255, 0.92), transparent 68%), linear-gradient(155deg, #FFFFFF 0%, #F5F5F5 58%, #E8E8E8 100%)',
        }}
      />

      {/* Silver & Light Black subtle ambient glows */}
      <div
        className="absolute -top-28 left-1/4 h-[28rem] w-[36rem] rounded-full blur-3xl"
        style={{ background: 'rgba(192, 192, 192, 0.20)' }}
      />
      <div
        className="absolute top-1/3 -right-24 h-[26rem] w-[26rem] rounded-full blur-3xl"
        style={{ background: 'rgba(56, 56, 56, 0.06)' }}
      />
      <div
        className="absolute -bottom-32 left-1/3 h-[22rem] w-[34rem] rounded-full blur-3xl"
        style={{ background: 'rgba(36, 36, 36, 0.06)' }}
      />

      {/* Subtle Silver & Charcoal gradient horizon line */}
      <div className="absolute inset-x-0 top-16 flex justify-center">
        <div className="relative h-px w-[82%] max-w-5xl">
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#C0C0C0]/60 to-transparent blur-[2px]" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#383838]/25 to-transparent" />
          <div className="absolute left-1/4 right-1/4 top-0 h-px bg-gradient-to-r from-transparent via-[#FFFFFF]/80 to-transparent" />
        </div>
      </div>

      {/* Transparent tsParticles sparkle field */}
      <SparklesCore
        background="transparent"
        minSize={0.55}
        maxSize={1.55}
        speed={0.4}
        particleDensity={60}
        particleColor={SPARKLE_COLORS}
        className="absolute inset-0 h-full w-full"
      />
    </div>
  )
}
