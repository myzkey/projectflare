import type { ReactNode } from "react";

export type TextButtonProps = {
  children: ReactNode;
  onClick(): void;
};

export function TextButton({ children, onClick }: TextButtonProps) {
  return (
    <button
      type="button"
      className="w-fit cursor-pointer text-[12.5px] font-medium text-brand-600 hover:underline"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
