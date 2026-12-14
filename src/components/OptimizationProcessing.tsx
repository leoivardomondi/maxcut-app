export function OptimizationProcessing() {
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center pl-[14%] pt-[8%] bg-transparent cursor-wait select-none">
      <div
        role="status"
        aria-live="polite"
        className="flex min-w-[152px] h-[52px] items-center justify-center gap-3 rounded-[2px] border border-[#b8b8b8] bg-white px-4 text-[12px] font-normal text-[#444444] shadow-[0_2px_8px_rgba(0,0,0,0.14)]"
      >
        <span
          aria-hidden="true"
          className="relative size-[24px] shrink-0 motion-reduce:animate-none"
          style={{ animation: 'spin 0.9s steps(8, end) infinite' }}
        >
          {Array.from({ length: 8 }, (_, index) => (
            <span
              key={index}
              className="absolute left-[10px] top-[10px] size-[4px] rounded-full bg-[#4a6482]"
              style={{
                transform: `rotate(${index * 45}deg) translateY(-9.5px)`,
                opacity: 0.14 + index * 0.122,
              }}
            />
          ))}
        </span>
        <span className="tracking-[0.01em]">Processing...</span>
      </div>
    </div>
  );
}
