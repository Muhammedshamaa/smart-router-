import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { BottomSheet, COLORS, NeoButton, SectionTitle } from './NeoUI';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { TranslationKey } from '../strings';

interface PWAInstallButtonProps {
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

export function PWAInstallButton({ t }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[14px] border border-white/85 bg-[#0a58b8]/85 text-white backdrop-blur-md text-[12px] font-bold hover:bg-[#0a58b8] shadow-[0_4px_12px_-6px_rgba(10,88,184,0.45)] cursor-pointer shrink-0 transition-colors"
      >
        <Download size={14} />
        <span>{t('pwa_install_btn')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[14px] border border-white/85 bg-[#0a58b8]/85 text-white backdrop-blur-md text-[12px] font-bold hover:bg-[#0a58b8] shadow-[0_4px_12px_-6px_rgba(10,88,184,0.45)] cursor-pointer shrink-0 transition-colors"
        >
          <Download size={14} />
          <span>{t('pwa_install_btn')}</span>
        </button>

        <BottomSheet open={showIOSGuide} onClose={() => setShowIOSGuide(false)}>
          <SectionTitle
            icon={<Share size={18} />}
            text={t('pwa_ios_title')}
            bg={COLORS.SKY}
          />
          <ol className="flex flex-col gap-2 text-[14px] text-[#14213d] leading-relaxed list-decimal list-inside">
            <li>{t('pwa_ios_step1')}</li>
            <li>{t('pwa_ios_step2')}</li>
          </ol>
          <NeoButton
            bg={COLORS.WHITE}
            onClick={() => setShowIOSGuide(false)}
            fullWidth
          >
            {t('pwa_close')}
          </NeoButton>
        </BottomSheet>
      </>
    );
  }

  return null;
}
