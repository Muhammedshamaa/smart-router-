interface Platform {
  getPlatform(): string;
  nativePromise(plugin: string, method: string, options: {backup: string}): Promise<{cancelled?: boolean}>;
}

export async function exportBackup(backup: string): Promise<'saved' | 'cancelled' | 'requested'> {
  const cap = (window as Window & { Capacitor?: Platform }).Capacitor;
  if (cap?.getPlatform() === 'android') {
    const result = await cap.nativePromise('VaultExport', 'save', { backup });
    return result.cancelled ? 'cancelled' : 'saved';
  }

  const url = URL.createObjectURL(new Blob([backup], {type: 'application/octet-stream'}));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = `smart-router-vault-${new Date().toISOString().slice(0, 10)}.enc`;
    document.body.appendChild(link);
    link.click();
    return 'requested';
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
