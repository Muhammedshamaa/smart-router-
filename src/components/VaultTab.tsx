import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  LockOpen,
  Router,
  Upload,
} from 'lucide-react';
import {
  BottomSheet,
  COLORS,
  NeoButton,
  NeoCard,
  NeoField,
  SectionTitle,
} from './NeoUI';
import {
  MIN_VAULT_PASSWORD_LENGTH,
  VaultError,
  changeVaultPassword,
  emptyVault,
  exportVaultBackup,
  importVaultBackup,
  loadVault,
  resetVault,
  saveVault,
  vaultFormat,
  type VaultData,
} from '../storage';
import type { TranslationKey } from '../strings';

interface VaultTabProps {
  supportsIspSetup?: boolean;
  busy?: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  onToast: (text: string, kind?: 'ok' | 'warn' | 'err' | 'info') => void;
  onCopy: (value: string, label?: string) => void;
  onRequestResetConfirm: (onConfirm: () => void) => void;
  onApplyIsp?: (user: string, pass: string) => Promise<void>;
}

export function VaultTab({
  supportsIspSetup = false,
  busy = false,
  t,
  onToast,
  onCopy,
  onRequestResetConfirm,
  onApplyIsp,
}: VaultTabProps) {
  const [fmt, setFmt] = useState<'none' | 'v2'>(() => vaultFormat());
  const [masterPass, setMasterPass] = useState<string | null>(null);
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [working, setWorking] = useState(false);

  const [formData, setFormData] = useState<VaultData>(() => emptyVault());

  // Change master password sheet
  const [changeOpen, setChangeOpen] = useState(false);
  const [oldPw, setOldPw] = useState('');
  const [newPw1, setNewPw1] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [changeErr, setChangeErr] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFmt(vaultFormat());
  }, []);

  const vaultErrMessage = (ex: unknown): string => {
    if (ex instanceof VaultError) {
      return ex.code === 'wrong_password' ? t('vault_wrong_pass') : t('vault_corrupt');
    }
    return t('vault_corrupt');
  };

  const handleCreate = async () => {
    if (pw1.length < MIN_VAULT_PASSWORD_LENGTH) {
      setErr(t('vault_pass_short_8'));
      return;
    }
    if (pw1 !== pw2) {
      setErr(t('vault_pass_mismatch'));
      return;
    }
    setWorking(true);
    setErr('');
    try {
      const initial = emptyVault();
      await saveVault(pw1, initial);
      setMasterPass(pw1);
      setFormData(initial);
      setFmt('v2');
      setPw1('');
      setPw2('');
      onToast(t('vault_ready'), 'ok');
    } catch {
      setErr(t('vault_corrupt'));
    } finally {
      setWorking(false);
    }
  };

  const handleUnlock = async () => {
    setWorking(true);
    setErr('');
    try {
      const data = await loadVault(pw1);
      setMasterPass(pw1);
      setFormData(data);
      setPw1('');
    } catch (ex) {
      setErr(vaultErrMessage(ex));
    } finally {
      setWorking(false);
    }
  };

  const handleSave = async () => {
    if (!masterPass) return;
    setWorking(true);
    try {
      await saveVault(masterPass, formData);
      onToast(t('vault_saved'), 'ok');
    } catch (ex) {
      const msg = ex instanceof Error ? ex.message : String(ex);
      onToast(`${t('err_other')}\n${msg}`, 'err');
    } finally {
      setWorking(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPw1.length < MIN_VAULT_PASSWORD_LENGTH) {
      setChangeErr(t('vault_pass_short_8'));
      return;
    }
    if (newPw1 !== newPw2) {
      setChangeErr(t('vault_pass_mismatch'));
      return;
    }
    setWorking(true);
    setChangeErr('');
    try {
      await changeVaultPassword(oldPw, newPw1);
      setMasterPass(newPw1);
      setOldPw('');
      setNewPw1('');
      setNewPw2('');
      setChangeOpen(false);
      onToast(t('vault_pass_changed'), 'ok');
    } catch (ex) {
      setChangeErr(vaultErrMessage(ex));
    } finally {
      setWorking(false);
    }
  };

  const handleExport = () => {
    const raw = exportVaultBackup();
    if (!raw) {
      onToast(t('vault_corrupt'), 'err');
      return;
    }
    const blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-router-vault-${new Date().toISOString().slice(0, 10)}.enc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast(t('vault_exported'), 'ok');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (!importVaultBackup(text)) {
        onToast(t('vault_import_invalid'), 'err');
        return;
      }
      setMasterPass(null);
      setFormData(emptyVault());
      setPw1('');
      setErr('');
      setFmt('v2');
      onToast(t('vault_imported'), 'info');
    } catch {
      onToast(t('vault_import_invalid'), 'err');
    }
  };

  const handleLock = () => {
    setMasterPass(null);
    setFormData(emptyVault());
    setPw1('');
    setErr('');
  };

  const askReset = () => {
    onRequestResetConfirm(() => {
      resetVault();
      setMasterPass(null);
      setFormData(emptyVault());
      setPw1('');
      setPw2('');
      setErr('');
      setFmt('none');
      onToast(t('vault_reset_done'), 'warn');
    });
  };

  const hiddenImportInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept=".enc,.txt"
      className="hidden"
      onChange={(e) => void handleImportFile(e)}
    />
  );

  if (fmt === 'none') {
    return (
      <div className="flex flex-col gap-3">
        {hiddenImportInput}
        <NeoCard bg={COLORS.WHITE}>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreate();
            }}
          >
            <SectionTitle icon={<Lock size={18} />} text={t('vault_title')} bg={COLORS.PURPLE} />
            <p className="text-[13px] text-[#14213d]">{t('vault_pass_short_8')}</p>
            <NeoField
              label={t('vault_master')}
              value={pw1}
              onChange={(v) => {
                setPw1(v);
                setErr('');
              }}
              type="password"
              showLabel={t('show_password')}
              hideLabel={t('hide_password')}
            />
            <NeoField
              label={t('vault_master_confirm')}
              value={pw2}
              onChange={(v) => {
                setPw2(v);
                setErr('');
              }}
              type="password"
              showLabel={t('show_password')}
              hideLabel={t('hide_password')}
              onEnter={() => void handleCreate()}
            />
            {err && <p className="text-[13px] font-bold text-[#c81e45]">{err}</p>}
            <NeoButton
              type="submit"
              bg={COLORS.MINT}
              icon={<Lock size={18} />}
              disabled={working}
              fullWidth
            >
              {t('vault_create_btn')}
            </NeoButton>
            <NeoButton
              bg={COLORS.WHITE}
              icon={<Upload size={18} />}
              onClick={() => fileInputRef.current?.click()}
              fullWidth
            >
              {t('vault_import')}
            </NeoButton>
            <p className="text-[12px] text-[#4a5b73]">{t('vault_warn_forget')}</p>
          </form>
        </NeoCard>
      </div>
    );
  }

  if (masterPass === null) {
    return (
      <div className="flex flex-col gap-3">
        {hiddenImportInput}
        <NeoCard bg={COLORS.WHITE}>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void handleUnlock();
            }}
          >
            <SectionTitle icon={<Lock size={18} />} text={t('vault_title')} bg={COLORS.PURPLE} />
            <p className="text-[13px] text-[#14213d]">{t('vault_locked_info')}</p>
            <NeoField
              label={t('vault_master')}
              value={pw1}
              onChange={(v) => {
                setPw1(v);
                setErr('');
              }}
              type="password"
              showLabel={t('show_password')}
              hideLabel={t('hide_password')}
              onEnter={() => void handleUnlock()}
            />
            {err && <p className="text-[13px] font-bold text-[#c81e45]">{err}</p>}
            <NeoButton
              type="submit"
              bg={COLORS.MINT}
              icon={<LockOpen size={18} />}
              disabled={working}
              fullWidth
            >
              {t('vault_unlock_btn')}
            </NeoButton>
            <NeoButton
              bg={COLORS.WHITE}
              icon={<Upload size={18} />}
              onClick={() => fileInputRef.current?.click()}
              fullWidth
            >
              {t('vault_import')}
            </NeoButton>
          </form>
        </NeoCard>
        <button
          type="button"
          onClick={askReset}
          className="text-[14px] font-bold text-[#c81e45] py-2 cursor-pointer hover:underline"
        >
          {t('vault_forgot')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <NeoCard bg={COLORS.PURPLE}>
        <div className="flex flex-col gap-3">
          <SectionTitle icon={<LockOpen size={18} />} text={t('vault_title')} bg={COLORS.PURPLE} />
          <p className="text-[12px] text-[#14213d]/80">{t('vault_sub')}</p>

          <div className="flex items-end gap-1.5">
            <div className="flex-1 min-w-0">
              <NeoField
                label={t('isp_user')}
                value={formData.isp_user}
                onChange={(v) => setFormData((prev) => ({ ...prev, isp_user: v }))}
              />
            </div>
            <button
              type="button"
              onClick={() => formData.isp_user && onCopy(formData.isp_user, t('isp_user'))}
              title={t('copy')}
              className="p-3 mb-0.5 rounded-[12px] hover:bg-black/10 cursor-pointer shrink-0"
            >
              <Copy size={19} color={COLORS.INK} />
            </button>
          </div>

          <div className="flex items-end gap-1.5">
            <div className="flex-1 min-w-0">
              <NeoField
                label={t('isp_pass')}
                value={formData.isp_pass}
                onChange={(v) => setFormData((prev) => ({ ...prev, isp_pass: v }))}
                type="password"
                showLabel={t('show_password')}
                hideLabel={t('hide_password')}
              />
            </div>
            <button
              type="button"
              onClick={() => formData.isp_pass && onCopy(formData.isp_pass, t('isp_pass'))}
              title={t('copy')}
              className="p-3 mb-0.5 rounded-[12px] hover:bg-black/10 cursor-pointer shrink-0"
            >
              <Copy size={19} color={COLORS.INK} />
            </button>
          </div>

          <NeoField
            label={t('isp_notes')}
            value={formData.notes}
            onChange={(v) => setFormData((prev) => ({ ...prev, notes: v }))}
          />

          {supportsIspSetup && onApplyIsp ? (
            <NeoButton
              bg={COLORS.SKY}
              icon={<Router size={18} />}
              disabled={working || busy}
              onClick={() => {
                if (!formData.isp_user.trim() || !formData.isp_pass) {
                  onToast(t('isp_fields_required'), 'warn');
                  return;
                }
                void onApplyIsp(formData.isp_user.trim(), formData.isp_pass);
              }}
              fullWidth
            >
              {t('isp_apply_btn')}
            </NeoButton>
          ) : (
            <p className="text-[11px] font-medium text-[#14213d]/70 px-0.5">
              {t('isp_unsupported')}
            </p>
          )}

          <div className="flex items-center gap-2 mt-1">
            <NeoButton
              bg={COLORS.MINT}
              icon={<CheckCircle2 size={18} />}
              onClick={() => void handleSave()}
              disabled={working}
              fullWidth
              className="flex-1"
            >
              {t('save_vault')}
            </NeoButton>
            <NeoButton
              bg={COLORS.WHITE}
              icon={<Lock size={18} />}
              onClick={handleLock}
              fullWidth
              className="flex-1"
            >
              {t('vault_lock_btn')}
            </NeoButton>
          </div>

          <div className="flex items-center gap-2">
            <NeoButton
              bg={COLORS.YELLOW}
              icon={<KeyRound size={18} />}
              onClick={() => {
                setOldPw('');
                setNewPw1('');
                setNewPw2('');
                setChangeErr('');
                setChangeOpen(true);
              }}
              fullWidth
              className="flex-1"
            >
              {t('vault_change_pass')}
            </NeoButton>
            <NeoButton
              bg={COLORS.WHITE}
              icon={<Download size={18} />}
              onClick={handleExport}
              fullWidth
              className="flex-1"
            >
              {t('vault_export')}
            </NeoButton>
          </div>
        </div>
      </NeoCard>

      <BottomSheet open={changeOpen} onClose={() => setChangeOpen(false)}>
        <SectionTitle
          icon={<KeyRound size={18} />}
          text={t('vault_change_pass')}
          bg={COLORS.YELLOW}
        />
        <NeoField
          label={t('vault_old_pass')}
          value={oldPw}
          onChange={(v) => {
            setOldPw(v);
            setChangeErr('');
          }}
          type="password"
          showLabel={t('show_password')}
          hideLabel={t('hide_password')}
        />
        <NeoField
          label={t('vault_new_pass')}
          value={newPw1}
          onChange={(v) => {
            setNewPw1(v);
            setChangeErr('');
          }}
          type="password"
          showLabel={t('show_password')}
          hideLabel={t('hide_password')}
        />
        <NeoField
          label={t('vault_master_confirm')}
          value={newPw2}
          onChange={(v) => {
            setNewPw2(v);
            setChangeErr('');
          }}
          type="password"
          showLabel={t('show_password')}
          hideLabel={t('hide_password')}
          onEnter={() => void handleChangePassword()}
        />
        {changeErr && <p className="text-[13px] font-bold text-[#c81e45]">{changeErr}</p>}
        <NeoButton
          bg={COLORS.MINT}
          icon={<CheckCircle2 size={18} />}
          disabled={working}
          onClick={() => void handleChangePassword()}
          fullWidth
        >
          {t('save_apply')}
        </NeoButton>
      </BottomSheet>
    </div>
  );
}
