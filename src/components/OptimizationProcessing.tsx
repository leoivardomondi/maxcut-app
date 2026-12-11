export function OptimizationProcessing() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[100] grid place-items-center">
      <div role="status" className="flex items-center gap-4 rounded-md border border-[#bcc9d5] bg-white px-6 py-4 text-[15px] text-[#25384b] shadow-md">
        <span aria-hidden="true" className="size-8 animate-spin rounded-full border-[3px] border-[#d9e7f2] border-t-[#087bc0] motion-reduce:animate-none" />
        <span>Processing…</span>
      </div>
    </div>
  );
}
