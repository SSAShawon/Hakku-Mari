interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = 'w-8 h-8' }: BrandMarkProps) {
  return (
    <img
      src="/favicon.svg"
      alt=""
      width={64}
      height={64}
      draggable={false}
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
    />
  );
}
