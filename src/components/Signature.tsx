export interface SignatureProps {
  readonly ariaLabel: string;
}

export function Signature({ ariaLabel }: SignatureProps) {
  return (
    <svg
      className="sig"
      viewBox="0 0 130 44"
      fill="none"
      role="img"
      aria-label={ariaLabel}
    >
      <path
        d="M14 29 C16 22, 18 17, 19 15 C19 18, 18 24, 17 29 C20 21, 25 16, 29 17 C31 18, 30 22, 33 26 C35 28, 39 24, 42 19 C41 24, 41 28, 44 28 C48 28, 52 22, 57 19 C53 19, 50 23, 52 27 C54 30, 60 28, 66 21 C71 15, 75 9, 76 7 C74 15, 71 23, 70 29 C73 25, 79 19, 82 19 C79 22, 76 24, 74 25 C77 25, 80 28, 84 28 C88 28, 91 22, 94 19 C93 23, 93 27, 96 27 C100 27, 104 22, 107 18 C104 27, 100 37, 93 40 C89 41, 91 36, 99 32 C106 29, 113 26, 119 24"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="43" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}
