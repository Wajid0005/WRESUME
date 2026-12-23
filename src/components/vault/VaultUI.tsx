'use client';

import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
}

export function VaultInput({ label, id, className = '', ...props }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-[#5F5E5A]">
        {label}
      </label>
      <input
        id={id}
        className={`h-[48px] w-full rounded-[14px] border border-[#D8D4CA] bg-[#FFFFFF] px-4 text-[15px] text-[#1C1C1E] placeholder:text-[#5F5E5A]/60 focus:outline-none focus:border-[#1C1C1E] ${className}`}
        {...props}
      />
    </div>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
}

export function VaultTextArea({
  label,
  hint,
  id,
  className = '',
  ...props
}: TextAreaProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[13px] font-medium text-[#5F5E5A]">
          {label}
        </label>
        {hint ? <span className="text-[12px] text-[#5F5E5A]">{hint}</span> : null}
      </div>
      <textarea
        id={id}
        className={`min-h-[104px] w-full rounded-[14px] border border-[#D8D4CA] bg-[#FFFFFF] px-4 py-3 text-[15px] leading-relaxed text-[#1C1C1E] placeholder:text-[#5F5E5A]/60 focus:outline-none focus:border-[#1C1C1E] resize-y ${className}`}
        {...props}
      />
    </div>
  );
}

interface SectionFrameProps {
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}

export function SectionFrame({
  title,
  subtitle,
  actionLabel,
  onAction,
  children,
}: SectionFrameProps) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[22px] font-semibold text-[#1C1C1E]">
            {title}
          </h2>
          <p className="text-[13px] text-[#5F5E5A]">{subtitle}</p>
        </div>
        {actionLabel && onAction ? (
          <button
            type="button"
            onClick={onAction}
            className="min-h-[44px] px-4 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold hover:bg-[#1C1C1E]/90 transition-colors cursor-pointer shrink-0"
          >
            {actionLabel}
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function EmptySectionState({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="rounded-[20px] border border-dashed border-[#D8D4CA] bg-[#FFFFFF]/50 px-6 py-10 text-center flex flex-col items-center gap-3">
      <p className="text-[15px] text-[#5F5E5A]">{message}</p>
      <button
        type="button"
        onClick={onAction}
        className="min-h-[44px] px-5 rounded-[14px] border border-[#1C1C1E] text-[14px] font-semibold text-[#1C1C1E] hover:bg-[#1C1C1E] hover:text-[#F7F5F0] transition-colors cursor-pointer"
      >
        {actionLabel}
      </button>
    </div>
  );
}

export function parseBulletLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean);
}

export function formatBulletLines(bullets: string[]): string {
  return bullets.join('\n');
}
