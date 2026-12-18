export function NormalStripOption({ checked, onChange }: {
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2 border-t border-[#ccc] pt-2 text-[12px] text-[#222]">
      <input
        className="mt-0.5"
        type="checkbox"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
      />
      <span>
        Prefer strip cuts in Normal
        <span className="block mt-1 text-[#555]">
          Allow smaller reusable offcuts to keep strips together. Panel positions stay the same.
        </span>
      </span>
    </label>
  );
}
