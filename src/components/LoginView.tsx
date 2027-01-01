import React, { useState } from 'react';
import { LockOpen, Router } from 'lucide-react';
import { COLORS, IconBadge, NeoButton, NeoCard, NeoField, Pill } from './NeoUI';
import type { RouterBrand } from '../storage';
import type { TranslationKey } from '../strings';
import { guessGateway } from '../routerDrivers';

interface LoginViewProps {
  initialBrand: RouterBrand;
  initialUrl: string;
  message?: string | null;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onLogin: (brand: RouterBrand, url: string, password: string) => Promise<void>;
}

export function LoginView({
  initialBrand,
  initialUrl,
  message,
  t,
  onLogin,
}: LoginViewProps) {
  const [brand, setBrand] = useState<RouterBrand>(initialBrand);
  const [url, setUrl] = useState(initialUrl || `http://${guessGateway()}`);
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<{ text: string; color: string }>({
    text: message || '',
    color: message ? COLORS.CORAL : COLORS.INK,
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (brand === 'tplink' && !password) {
      setStatus({ text: t('enter_pass_warn'), color: COLORS.CORAL });
      return;
    }
    setLoading(true);
    setStatus({ text: t('connecting'), color: COLORS.INK });
    try {
      await onLogin(brand, url, password);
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
          <h1 className="text-[21px] font-bold text-[#14213d]">{t('app_title')}</h1>
          <p className="text-[13px] text-[#14213d]">{t('login_sub')}</p>
          <Pill bg={COLORS.WHITE}>{t('sim_badge')}</Pill>
        </div>
      </NeoCard>

      <NeoCard bg={COLORS.WHITE} padding="p-4">
        <form
          className="flex flex-col gap-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <div className="w-full">
            <label className="block text-[12px] font-bold text-[#14213d] mb-1 px-0.5">
              {t('router_brand')}
            </label>
            <select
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

          <NeoField
            label={t('router_url')}
            value={url}
            onChange={setUrl}
            type="url"
            inputMode="url"
          />

          <NeoField
            label={t('router_pass')}
            value={password}
            onChange={setPassword}
            type="password"
            showLabel={t('show_password')}
            hideLabel={t('hide_password')}
            onEnter={() => void handleSubmit()}
          />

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

          <p className="text-[12px] text-[#4a5b73] leading-relaxed">{t('login_hint')}</p>
          <p className="text-[11px] text-[#4a5b73] leading-relaxed border-t border-[#14213d]/10 pt-2.5">
            {t('sim_note')}
          </p>
        </form>
      </NeoCard>
    </div>
  );
}
