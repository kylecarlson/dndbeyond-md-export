import browser from 'webextension-polyfill';

const DEFAULT_SETTINGS = {
  savePath: '',
  downloadImages: false,
  imageSyntax: 'standard',
  linkStyle: 'absolute',
};

export async function getSettings() {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...settings };
}

export async function saveSettings(partialSettings) {
  const current = await getSettings();
  const updated = { ...current, ...partialSettings };
  await browser.storage.local.set({ settings: updated });
}
