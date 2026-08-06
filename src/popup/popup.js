import browser from 'webextension-polyfill';
import { MESSAGE_TYPES } from '../constants/messages.js';
import { convertHtmlToMarkdown, formatStructuredMarkdown } from '../utils/markdown-converter.js';
import { getSettings, saveSettings } from '../utils/storage.js';

const generateBtn = document.getElementById('generate-btn');
const saveBtn = document.getElementById('save-btn');
const preview = document.getElementById('markdown-preview');
const linkStyleSelect = document.getElementById('link-style');

let currentMarkdown = '';

getSettings().then((settings) => {
  linkStyleSelect.value = settings.linkStyle;
});

linkStyleSelect.addEventListener('change', () => {
  saveSettings({ linkStyle: linkStyleSelect.value });
});

generateBtn.addEventListener('click', async () => {
  try {
    generateBtn.disabled = true;
    generateBtn.textContent = 'Generating...';

    const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!activeTab.id) throw new Error('No active tab found');

    const content = await browser.tabs.sendMessage(activeTab.id, { type: MESSAGE_TYPES.EXTRACT_CONTENT }).catch((error) => {
      throw new Error(`Content script not loaded. Make sure you're on a D&D Beyond page. Error: ${error.message}`);
    });
    if (!content) throw new Error('Failed to get page content');

    currentMarkdown = content.structured
      ? formatStructuredMarkdown(content.markdown, content.title, content.url)
      : convertHtmlToMarkdown(content.html, content.title, content.url, { linkStyle: linkStyleSelect.value });

    preview.textContent = currentMarkdown;
    preview.classList.remove('placeholder');
    saveBtn.disabled = false;
  } catch (error) {
    console.error('Error generating markdown:', error);
    preview.textContent = `Error: ${error instanceof Error ? error.message : 'Unknown error'}`;
    preview.classList.add('placeholder');
  } finally {
    generateBtn.disabled = false;
    generateBtn.textContent = 'Generate';
  }
});

saveBtn.addEventListener('click', async () => {
  if (!currentMarkdown) return;

  try {
    const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
    const filename = `${slugify(activeTab.title || 'export')}.md`;
    const blob = new Blob([currentMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(url);
    }, 100);
  } catch (error) {
    console.error('Error saving markdown:', error);
    alert(`Error saving file: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
});

function slugify(value) {
  return value
    .replaceAll(/[^(a-z0-9)]/gi, '-')
    .replaceAll(/-+/g, '-')
    .replaceAll(/^(-)|(-)$/g, '')
    .toLowerCase();
}

console.log('DDBME popup loaded');
