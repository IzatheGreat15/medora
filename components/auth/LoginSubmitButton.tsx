"use client";

import { useFormStatus } from "react-dom";
import LoadingSpinner from "@/components/shared/LoadingSpinner";

export default function LoginSubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-[#176B55] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#125542] focus:outline-none focus:ring-2 focus:ring-[#176B55] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? <LoadingSpinner label="Signing in..." size={17} /> : "Sign in"}
    </button>
  );
}
