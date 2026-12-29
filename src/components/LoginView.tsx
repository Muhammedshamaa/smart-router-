import React, { useState } from 'react';
import { LockOpen, Router } from 'lucide-react';
import { COLORS, IconBadge, NeoButton, NeoCard, NeoField, Pill } from './NeoUI';
import type { RouterBrand } from '../storage';
import type { TranslationKey } from '../strings';
import { localAdminUrl } from '../localAdmin';

interface LoginViewProps {
  initialBrand: RouterBrand;
  message?: string | null;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onLogin: (brand: RouterBrand) => Promise<void>;
}

export function LoginView({
  initialBrand,
  message,
  t,
  onLogin,
}: LoginViewProps) {
  const [brand, setBrand] = useState<RouterBrand>(initialBrand);
  const [url, setUrl] = useState('192.168.1.1');
  const adminUrl = localAdminUrl(url);
  const [status, setStatus] = useState<{ text: string; color: string }>({
    text: message || '',
    color: message ? COLORS.CORAL : COLORS.INK,
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setLoading(true);
    setStatus({ text: t('connecting'), color: COLORS.INK });
    try {
      await onLogin(brand);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('err_other');
      setStatus({ text: msg, color: COLORS.CORAL });
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <NeoCard bg={COLORS.YELLOW} padding="p-5">
        <div className="flex flex-col items-center text-center gap-2">
          <IconBadge bg={COLORS.SKY} sizeClass="p-4">
            <Router size={44} strokeWidth={2.2} />
          </IconBadge>
          <h1 className="text-[21px] font-bold text-[#232323]">{t('app_title')}</h1>
          <p className="text-[13px] text-[#232323]">{t('login_sub')}</p>

        </div>
      </NeoCard>

      <NeoCard bg={COLORS.WHITE} padding="p-4">
        <div className="flex flex-col gap-3">
          <p className="text-sm">{t('local_help')}</p>
          <NeoField label={t('router_url')} value={url} onChange={setUrl} inputMode="url" />
          {adminUrl ? (
            <a href={adminUrl} target="_blank" rel="noopener noreferrer"
              className="neo-btn bg-[#4CC9F0] flex items-center justify-center">
              {t('open_router_page')}
            </a>
          ) : <p role="alert">{t('local_error')}</p>}
        </div>
      </NeoCard>
      <NeoCard bg={COLORS.WHITE} padding="p-4">
        <Pill bg={COLORS.YELLOW}>{t('sim_badge')}</Pill>
        <p className="text-sm my-3">{t('sim_note')}</p>
        <form
          className="flex flex-col gap-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <div className="w-full">
            <label className="block text-[12px] font-bold text-[#232323] mb-1 px-0.5">
              {t('router_brand')}
            </label>
            <select aria-label={t('router_brand')}
              value={brand}
              onChange={(e) => setBrand(e.target.value as RouterBrand)}
              className="neo-input w-full py-3 px-3.5 cursor-pointer font-semibold"
            >
              <option value="tplink">TP-Link (VR600 / Archer / MR)</option>
              <option value="universal">{t('brand_universal')}</option>
              <option value="huawei">{t('brand_huawei')}</option>
              <option value="zte">{t('brand_zte')}</option>
            </select>
          </div>

          {status.text && (
            <p
              style={{ color: status.color }}
              className="text-[13px] font-bold whitespace-pre-line"
            >
              {status.text}
            </p>
          )}

          <NeoButton
            type="submit"
            bg={COLORS.MINT}
            icon={<LockOpen size={18} />}
            disabled={loading}
            fullWidth
          >
            {t('login_btn')}
          </NeoButton>

        </form>
      </NeoCard>
    </div>
  );
}
