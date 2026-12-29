import React, { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export const COLORS = {
  BG: '#eef5fb',
  INK: '#14213d',
  MUTED: '#4a5b73',
  YELLOW: 'rgba(255, 224, 142, 0.50)',
  MINT: 'rgba(66, 214, 173, 0.38)',
  CORAL: 'rgba(235, 72, 108, 0.84)',
  SKY: 'rgba(114, 206, 245, 0.40)',
  PURPLE: 'rgba(196, 158, 250, 0.38)',
  GRAY: 'rgba(215, 225, 236, 0.50)',
  WHITE: 'rgba(255, 255, 255, 0.56)',
  BLUE: '#0a58b8',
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
  padding = 'p-4',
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
        onClick
          ? 'cursor-pointer hover:brightness-[1.03] active:scale-[0.99]'
          : ''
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
      <h2 className="text-[16px] font-bold text-[#14213d] flex-1 leading-snug">{text}</h2>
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
      className={`neo-btn inline-flex items-center justify-center gap-2 px-3.5 py-2.5 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${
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
  useEffect(() => {
    if (!reveal) return;
    const timer = window.setTimeout(() => setReveal(false), 10_000);
    return () => window.clearTimeout(timer);
  }, [reveal]);
  useEffect(() => { if (!value) setReveal(false); }, [value]);
  const resolvedType = isPassword ? (reveal ? 'text' : 'password') : type;

  return (
    <div className="w-full">
      <label className="block text-[12px] font-bold text-[#14213d] mb-1.5 px-0.5">
        {label}
      </label>
      <div className="relative flex items-center">
        {icon && (
          <span className="absolute start-3.5 text-[#4a5b73] pointer-events-none flex items-center">
            {icon}
          </span>
        )}
        <input
          aria-label={label}
          type={resolvedType}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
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
          } ${error ? '!border-[#eb486c] !shadow-[0_0_0_2px_rgba(235,72,108,0.45)]' : ''}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setReveal((v) => !v)}
            aria-label={reveal ? hideLabel : showLabel}
            className="absolute end-2.5 p-1.5 text-[#4a5b73] hover:text-[#14213d] cursor-pointer rounded-lg hover:bg-white/40 transition-colors"
          >
            {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
      {error && (
        <p className="text-[12px] font-bold text-[#c81e45] mt-1 px-0.5">{error}</p>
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
  activeColor = 'rgba(20, 194, 148, 0.88)',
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
        backgroundColor: checked ? activeColor : 'rgba(180, 196, 214, 0.55)',
      }}
      className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-white/80 shadow-[inset_0_1px_3px_rgba(20,33,61,0.16),0_0_0_1px_rgba(20,33,61,0.06)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed backdrop-blur-md"
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white/95 shadow-[0_2px_6px_rgba(20,33,61,0.22)] transition-transform ${
          checked
            ? 'ltr:translate-x-[22px] rtl:-translate-x-[22px]'
            : 'ltr:translate-x-[3px] rtl:-translate-x-[3px]'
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1f38]/30 backdrop-blur-sm p-4 animate-fade-in"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="glass-modal w-full max-w-[380px] rounded-[24px] p-5 flex flex-col gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-[17px] font-bold text-[#14213d]">{title}</h3>
        <p className="text-[14px] text-[#2c3f59] leading-relaxed">{body}</p>
        <div className="flex items-center justify-end gap-2.5 mt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-[14px] font-bold text-[#14213d] cursor-pointer rounded-xl hover:bg-white/50 transition-colors"
          >
            {cancelLabel}
          </button>
          <NeoButton
            onClick={onConfirm}
            bg={danger ? '#af2047' : COLORS.MINT}
            fg={danger ? '#ffffff' : COLORS.INK}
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0f1f38]/30 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="glass-modal w-full max-w-[460px] max-h-[88vh] overflow-y-auto rounded-t-[28px] border-b-0 px-5 pt-3 pb-8 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 rounded-full bg-[#14213d]/20 mx-auto mb-4" />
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
    ok: { bg: 'rgba(66, 214, 173, 0.78)', fg: '#0e241d' },
    warn: { bg: 'rgba(255, 224, 142, 0.86)', fg: '#2b2209' },
    err: { bg: '#af2047', fg: '#ffffff' },
    info: { bg: 'rgba(114, 206, 245, 0.82)', fg: '#0c2338' },
  }[toast.kind];

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-28px)] max-w-[416px] pointer-events-none animate-fade-in"
    >
      <div
        style={{ backgroundColor: palette.bg, color: palette.fg }}
        className="neo-card px-4 py-3 text-[14px] font-bold text-center whitespace-pre-line rounded-[18px]"
      >
        {toast.text}
      </div>
    </div>
  );
}
