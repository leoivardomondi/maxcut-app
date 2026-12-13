export function OptimizationProcessing() {
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center pl-[14%] pt-[8%] cursor-wait select-none">
      <div
        role="status"
        aria-live="polite"
        className="flex min-w-[144px] min-h-[64px] items-center justify-center gap-3 rounded-[2px] border border-[#d6d6d6] bg-white px-4 py-3 text-[12.5px] font-normal text-[#4a4a4a] shadow-[0_1px_4px_rgba(0,0,0,0.12)]"
      >
        <span
          aria-hidden="true"
          className="relative size-7 shrink-0 animate-spin motion-reduce:animate-none"
        >
          {Array.from({ length: 10 }, (_, index) => (
            <span
              key={index}
              className="absolute left-[12px] top-[12px] size-[4px] rounded-full bg-[#0b6eb5]"
              style={{
                transform: `rotate(${index * 36}deg) translateY(-11px)`,
                opacity: 0.22 + index * 0.085,
              }}
            />
          ))}
        </span>
        <span>Processing...</span>
      </div>
    </div>
  );
}
