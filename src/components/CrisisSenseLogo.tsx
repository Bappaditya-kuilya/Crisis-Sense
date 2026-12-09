import React from "react";

export function CrisisSenseLogo({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16.18 4.92a2.1 2.1 0 0 1 3.64 0l12.42 21.52A2.1 2.1 0 0 1 30.42 29.6H5.58a2.1 2.1 0 0 1-1.82-3.16L16.18 4.92Z"
        stroke="#E54D3D"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="rgba(229, 77, 61, 0.14)"
      />
      <path
        d="M8.5 23.2h4.1l2.3-5.2 2.9 7.1 2.3-4.6 1.8 2.7h5.6"
        stroke="#F87171"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
