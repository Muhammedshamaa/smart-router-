import React, { useMemo, useState } from 'react';
import { ExternalLink, LockOpen } from 'lucide-react';
import routerIcon from '../assets/images/colorful_router_icon_1798815587532.jpg';
import { COLORS, NeoButton, NeoCard, NeoField, Pill } from './NeoUI';
import type { RouterBrand } from '../storage';
import type { TranslationKey } from '../strings';
import {
  ROUTER_BRANDS,
  getModelsByBrand,
  getRouterModel,
  guessGateway,
  safeHttpUrl,
} from '../routerDrivers';

interface LoginViewProps {
  initialBrand: RouterBrand;
  initialModel: string;
  initialUrl: string;
  initialUsername: string;
  isNative?: boolean;
  message?: string | null;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onLogin: (
    brand: RouterBrand,
    modelId: string,
    url: string,
    username: string,
    password: string,
  ) => Promise<void>;
}

export function LoginView({
  initialBrand,
  initialModel,
  initialUrl,
  initialUsername,
  isNative = false,
  message,
  t,
  onLogin,
}: LoginViewProps) {
  const initialSpec = useMemo(
    () => getRouterModel(initialModel, initialBrand),
    [initialModel, initialBrand],
  );
  const [brand, setBrand] = useState<RouterBrand>(initialSpec.brand);
  const [modelId, setModelId] = useState<string>(initialSpec.id);
  const [url, setUrl] = useState(initialUrl || `http://${initialSpec.defaultGateway || guessGateway()}`);
  const [username, setUsername] = useState(initialUsername || initialSpec.defaultUser);
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<{ text: string; color: string }>({
    text: message || '',
    color: message ? COLORS.CORAL : COLORS.INK,
  });
  const [loading, setLoading] = useState(false);

  const brandModels = useMemo(() => getModelsByBrand(brand), [brand]);
  const selectedModel = useMemo(
    () => getRouterModel(modelId, brand),
    [modelId, brand],
  );

  const handleBrandChange = (nextBrand: RouterBrand) => {
    const models = getModelsByBrand(nextBrand);
    const first = models[0];
    setBrand(nextBrand);
    if (first) {
      setModelId(first.id);
      setUsername(first.defaultUser);
    }
    setStatus({ text: '', color: COLORS.INK });
  };

  const handleModelChange = (nextModelId: string) => {
    const spec = getRouterModel(nextModelId, brand);
    setModelId(spec.id);
    setUsername(spec.defaultUser);
  };

  const handleSubmit = async () => {
    if (brand !== 'universal' && !password) {
      setStatus({ text: t('enter_pass_warn'), color: COLORS.CORAL });
      return;
    }
    setLoading(true);
    setStatus({ text: t('connecting'), color: COLORS.INK });
    try {
      await onLogin(brand, selectedModel.id, url, username.trim() || selectedModel.defaultUser, password);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('err_other');
      setStatus({ text: msg, color: COLORS.CORAL });
      setLoading(false);
    }
  };

  const normalizedHref = safeHttpUrl(url.includes('://') ? url : `http://${url}`);

  const brandOptionLabel = (id: RouterBrand, fallback: string) => {
    if (id === 'universal') return t('brand_universal');
    if (id === 'other') return t('model_other_group');
    return fallback;
  };

  return (
    <div className="flex flex-col gap-3">
      <NeoCard bg={COLORS.YELLOW} padding="px-3.5 py-2.5">
        <div className="flex items-center gap-3">
          <div className="w-[58px] h-[58px] rounded-[16px] overflow-hidden border border-white/85 shadow-[0_6px_16px_-6px_rgba(20,40,74,0.22)] shrink-0 bg-white/40">
            <img
              src={routerIcon}
              alt={t('app_title')}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.28]"
            />
          </div>
          <div className="flex flex-col gap-0.5 flex-1 min-w-0">
            <h1 className="text-[18px] font-bold text-[#14213d] leading-tight truncate">
              {t('app_title')}
            </h1>
            <p className="text-[12px] text-[#14213d]/85 truncate">{t('login_sub')}</p>
            <div className="mt-1">
              <Pill bg={isNative && (brand === 'tplink' || brand === 'huawei') ? COLORS.MINT : COLORS.WHITE}>
                {isNative && (brand === 'tplink' || brand === 'huawei')
                  ? t('live_ready_badge')
                  : t('sim_badge')}
              </Pill>
            </div>
          </div>
        </div>
      </NeoCard>

      <NeoCard bg={COLORS.WHITE} padding="p-4">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <div className="flex flex-col gap-1">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label
                  htmlFor="router-brand"
                  className="block text-[12px] font-bold text-[#14213d] mb-1 px-0.5 truncate"
                >
                  {t('router_brand')}
                </label>
                <select
                  id="router-brand"
                  value={brand}
                  onChange={(e) => handleBrandChange(e.target.value as RouterBrand)}
                  className="neo-input w-full py-2.5 px-2.5 text-[13px] cursor-pointer font-semibold truncate"
                >
                  {ROUTER_BRANDS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {brandOptionLabel(b.id, b.label)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="router-model"
                  className="block text-[12px] font-bold text-[#14213d] mb-1 px-0.5 truncate"
                >
                  {t('router_model')}
                </label>
                <select
                  id="router-model"
                  value={selectedModel.id}
                  onChange={(e) => handleModelChange(e.target.value)}
                  className="neo-input w-full py-2.5 px-2.5 text-[13px] cursor-pointer font-semibold truncate"
                >
                  {brandModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {brand !== 'universal' && (
              <p className="text-[11px] font-medium text-[#4a5b73] px-0.5">
                {selectedModel.lineTech} ·{' '}
                {selectedModel.has5g ? t('dual_band') : t('single_band')}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0">
              <NeoField
                label={t('router_url')}
                value={url}
                onChange={setUrl}
                type="url"
                inputMode="url"
              />
            </div>
            <div className="min-w-0">
              <NeoField
                label={t('router_user')}
                value={username}
                onChange={setUsername}
                placeholder={brand === 'tplink' ? 'admin' : undefined}
              />
            </div>
          </div>
          {brand === 'tplink' && (
            <p className="text-[11px] font-medium text-[#4a5b73] -mt-2 px-0.5">
              {t('username_optional_hint')}
            </p>
          )}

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

          {normalizedHref && (
            <a
              href={normalizedHref}
              target="_blank"
              rel="noopener noreferrer"
              className="neo-btn inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-white/55 text-[#14213d] w-full text-[13px] font-bold"
            >
              <ExternalLink size={16} />
              <span>{t('open_router_page')}</span>
            </a>
          )}

          <p className="text-[12px] text-[#4a5b73] leading-relaxed">{t('login_hint')}</p>
          <p className="text-[11px] text-[#4a5b73] leading-relaxed border-t border-[#14213d]/10 pt-2.5">
            {isNative ? t('tplink_live_note') : t('sim_note')}
          </p>
        </form>
      </NeoCard>
    </div>
  );
}
