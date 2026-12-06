import { LoaderCircle } from "lucide-react";

type LoadingSpinnerProps = {
  label: string;
  className?: string;
  size?: number;
  showLabel?: boolean;
};

export default function LoadingSpinner({
  label,
  className = "",
  size = 20,
  showLabel = true,
}: LoadingSpinnerProps) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 ${className}`}
    >
      <LoaderCircle
        size={size}
        className="shrink-0 animate-spin"
        aria-hidden="true"
      />
      <span className={showLabel ? undefined : "sr-only"}>{label}</span>
    </span>
  );
}
