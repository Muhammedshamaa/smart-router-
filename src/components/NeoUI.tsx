import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export const COLORS = {
  BG: '#FFF8E7',
  INK: '#232323',
  MUTED: '#5A5A5A',
  YELLOW: '#FFD166',
  MINT: '#06D6A0',
  CORAL: '#EF476F',
  SKY: '#4CC9F0',
  PURPLE: '#C77DFF',
  GRAY: '#D9D9D9',
  WHITE: '#FFFFFF',
  BLUE: '#0B5FC4',
} as const;

interface CardProps {
  children: React.ReactNode;
  bg?: string;
  padding?: string;
  onClick?: () => void;
  className?: string;
}

export function NeoCard({
  children,
  bg = COLORS.WHITE,
  padding = 'p-3.5',
  onClick,
  className = '',
}: CardProps) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      style={{ backgroundColor: bg }}
      className={`neo-card w-full text-start ${padding} ${
        onClick ? 'cursor-pointer active:translate-x-[1px] active:translate-y-[1px] transition-transform' : ''
      } ${className}`}
    >
      {children}
    </Tag>
  );
}

interface BadgeProps {
  children: React.ReactNode;
  bg?: string;
  sizeClass?: string;
}

export function IconBadge({
  children,
  bg = COLORS.SKY,
  sizeClass = 'p-2',
}: BadgeProps) {
  return (
    <div
      style={{ backgroundColor: bg, color: COLORS.INK }}
      className={`neo-badge shrink-0 inline-flex items-center justify-center ${sizeClass}`}
    >
      {children}
    </div>
  );
}

interface PillProps {
  children: React.ReactNode;
  bg?: string;
  color?: string;
}

export function Pill({ children, bg = COLORS.MINT, color = COLORS.INK }: PillProps) {
  return (
    <span
      style={{ backgroundColor: bg, color }}
      className="neo-pill inline-flex items-center px-2.5 py-0.5 text-[11px] font-bold leading-tight whitespace-nowrap"
    >
      {children}
    </span>
  );
}

interface SectionTitleProps {
  icon: React.ReactNode;
  text: string;
  bg?: string;
}

export function SectionTitle({ icon, text, bg = COLORS.SKY }: SectionTitleProps) {
  return (
    <div className="flex items-center gap-2.5">
      <IconBadge bg={bg} sizeClass="p-1.5">
        {icon}
      </IconBadge>
      <h2 className="text-[16px] font-bold text-[#232323] flex-1 leading-snug">{text}</h2>
    </div>
  );
}

interface BtnProps {
  children: React.ReactNode;
  onClick?: () => void;
  bg?: string;
  fg?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  fullWidth?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}

export function NeoButton({
  children,
  onClick,
  bg = COLORS.YELLOW,
  fg = COLORS.INK,
  icon,
  disabled = false,
  fullWidth = false,
  type = 'button',
  className = '',
}: BtnProps) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        backgroundColor: disabled ? COLORS.GRAY : bg,
        color: disabled ? COLORS.MUTED : fg,
      }}
      className={`neo-btn inline-flex items-center justify-center gap-2 px-3.5 py-2.5 cursor-pointer disabled:cursor-not-allowed ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span className="truncate">{children}</span>
    </button>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'password' | 'url' | 'number';
  placeholder?: string;
  error?: string;
  onEnter?: () => void;
  icon?: React.ReactNode;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  showLabel?: string;
  hideLabel?: string;
}

export function NeoField({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  error,
  onEnter,
  icon,
  inputMode,
  showLabel = 'Show',
  hideLabel = 'Hide',
}: FieldProps) {
  const [reveal, setReveal] = useState(false);
  const isPassword = type === 'password';
  const resolvedType = isPassword ? (reveal ? 'text' : 'password') : type;

  return (
    <div className="w-full">
      <label className="block text-[12px] font-bold text-[#232323] mb-1 px-0.5">
        {label}
      </label>
      <div className="relative flex items-center">
        {icon && (
          <span className="absolute start-3.5 text-[#5A5A5A] pointer-events-none flex items-center">
            {icon}
          </span>
        )}
        <input
          aria-label={label}
          type={resolvedType}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
          placeholder={placeholder}
          className={`neo-input w-full py-3 ${icon ? 'ps-10' : 'ps-3.5'} ${
            isPassword ? 'pe-11' : 'pe-3.5'
          } ${error ? 'border-[#EF476F]' : ''}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setReveal((v) => !v)}
            aria-label={reveal ? hideLabel : showLabel}
            className="absolute end-2.5 p-1.5 text-[#5A5A5A] hover:text-[#232323] cursor-pointer"
          >
            {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {error && (
        <p className="text-[12px] font-bold text-[#EF476F] mt-1 px-0.5">{error}</p>
      )}
    </div>
  );
}

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  activeColor?: string;
}

export function NeoSwitch({
  label,
  checked,
  onChange,
  disabled = false,
  activeColor = COLORS.MINT,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        backgroundColor: checked ? activeColor : COLORS.GRAY,
      }}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-[#232323] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full border-2 border-[#232323] bg-white transition-transform ${
          checked
            ? 'ltr:translate-x-[22px] rtl:-translate-x-[22px]'
            : 'ltr:translate-x-[2px] rtl:-translate-x-[2px]'
        }`}
      />
    </button>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

function useModalBehavior(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useModalBehavior(open, onCancel);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 animate-fade-in"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[380px] bg-white rounded-[18px] border-2 border-[#232323] p-5 flex flex-col gap-3 shadow-[4px_4px_0_0_#232323]"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-[17px] font-bold text-[#232323]">{title}</h3>
        <p className="text-[14px] text-[#232323] leading-relaxed">{body}</p>
        <div className="flex items-center justify-end gap-2.5 mt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-[14px] font-bold text-[#232323] cursor-pointer hover:underline"
          >
            {cancelLabel}
          </button>
          <NeoButton
            onClick={onConfirm}
            bg={danger ? COLORS.CORAL : COLORS.MINT}
            fg={danger ? COLORS.WHITE : COLORS.INK}
          >
            {confirmLabel}
          </NeoButton>
        </div>
      </div>
    </div>
  );
}

export function BottomSheet({ open, onClose, children }: ModalProps) {
  useModalBehavior(open, onClose);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-[440px] max-h-[88vh] overflow-y-auto bg-[#FFF8E7] rounded-t-[24px] border-t-2 border-x-2 border-[#232323] px-5 pt-3 pb-7 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 rounded-full bg-[#232323]/25 mx-auto mb-4" />
        <div className="flex flex-col gap-3">{children}</div>
      </div>
    </div>
  );
}

export interface ToastItem {
  id: number;
  text: string;
  kind: 'ok' | 'warn' | 'err' | 'info';
}

export function ToastBanner({ toast }: { toast: ToastItem | null }) {
  if (!toast) return null;
  const palette = {
    ok: { bg: COLORS.MINT, fg: COLORS.INK },
    warn: { bg: COLORS.YELLOW, fg: COLORS.INK },
    err: { bg: COLORS.CORAL, fg: COLORS.WHITE },
    info: { bg: COLORS.SKY, fg: COLORS.INK },
  }[toast.kind];

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-28px)] max-w-[412px] pointer-events-none animate-fade-in"
    >
      <div
        style={{ backgroundColor: palette.bg, color: palette.fg }}
        className="neo-card px-4 py-3 text-[14px] font-bold text-center whitespace-pre-line"
      >
        {toast.text}
      </div>
    </div>
  );
}
