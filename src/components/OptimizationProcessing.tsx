export function OptimizationProcessing() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[100] grid place-items-center">
      <div role="status" className="flex min-h-[94px] items-center gap-4 rounded-lg border border-[#bcc9d5] bg-white px-5 text-[17px] text-[#25384b] shadow-sm">
        <span aria-hidden="true" className="relative size-12 shrink-0 animate-spin motion-reduce:animate-none">
          {Array.from({ length: 12 }, (_, index) => (
            <span
              key={index}
              className="absolute left-[21px] top-[21px] size-1.5 rounded-full bg-[#087bc0]"
              style={{ transform: `rotate(${index * 30}deg) translateY(-21px)`, opacity: 0.35 + index * 0.055 }}
            />
          ))}
        </span>
        <span>Processing…</span>
      </div>
    </div>
  );
}
