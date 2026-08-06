import browser from 'webextension-polyfill';
import { MESSAGE_TYPES } from '../constants/messages.js';

function txt(el) {
  return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
}

function cell(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n+/g, ' ')
    .trim();
}

function mdTable(headers, rows) {
  if (!rows.length) return '';
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((row) => `| ${row.map(cell).join(' | ')} |`).join('\n');
  return [head, sep, body].join('\n');
}

const NOISE_TAGS = new Set(['STYLE', 'SCRIPT', 'SVG', 'NOSCRIPT', 'BUTTON', 'INPUT']);

function isNoisyEl(node) {
  const className = typeof node.className === 'string' ? node.className : '';
  return /screenreaderOnly|manage-custom-link|styles_buttons__|inventory-filter/.test(className);
}

function htmlToMarkdown(root) {
  if (!root) return '';

  function walk(node) {
    if (node.nodeType === 3) return node.textContent.replace(/\s+/g, ' ');
    if (node.nodeType !== 1) return '';
    if (NOISE_TAGS.has(node.tagName.toUpperCase()) || isNoisyEl(node)) return '';

    const className = typeof node.className === 'string' ? node.className : '';
    if (/ct-feature-snippet__limited-use(?!-)/.test(className)) {
      const total = node.querySelectorAll('.ct-slot-manager__slot').length;
      const used = node.querySelectorAll('.ct-slot-manager__slot--used').length;
      const reset = txt(node.querySelector('.ct-feature-snippet__limited-use-reset'));
      return total ? `\n*Uses: ${total - used}/${total}${reset ? ` (recharges on ${reset})` : ''}*\n\n` : '';
    }

    const kids = () => Array.from(node.childNodes).map(walk).join('');

    switch (node.tagName) {
      case 'BR':
        return '\n';
      case 'STRONG':
      case 'B': {
        const t = kids().trim();
        return t ? `**${t}**` : '';
      }
      case 'EM':
      case 'I': {
        const t = kids().trim();
        return t ? `*${t}*` : '';
      }
      case 'A': {
        const t = kids().trim();
        const href = node.getAttribute('href');
        return href && t ? `[${t}](${href})` : t;
      }
      case 'LI':
        return `- ${kids().trim()}\n`;
      case 'UL':
      case 'OL':
        return `\n${kids()}\n`;
      case 'P':
      case 'DIV': {
        const t = kids().trim();
        return t ? `${t}\n\n` : '';
      }
      case 'H1':
      case 'H2':
      case 'H3':
      case 'H4': {
        const t = kids().trim();
        return t ? `\n**${t}**\n\n` : '';
      }
      default:
        return kids();
    }
  }

  return walk(root).replace(/\n{3,}/g, '\n\n').trim();
}

function isCharacterSheet() {
  return /^\/characters\/\d+/.test(location.pathname) && !!document.querySelector('.ct-character-sheet-desktop');
}

function extractHeader() {
  const tidbits = document.querySelector('.ddbc-character-tidbits');
  if (!tidbits) return '';

  const avatar = tidbits.querySelector('.ddbc-character-avatar__portrait');
  const summary = ['.ddbc-character-summary__gender', '.ddbc-character-summary__race', '.ddbc-character-summary__classes']
    .map((selector) => txt(tidbits.querySelector(selector)))
    .filter(Boolean)
    .join(' ');
  const level = txt(tidbits.querySelector('.ddbc-character-progression-summary'));

  const lines = [];
  if (avatar?.src) lines.push(`![Character portrait](${avatar.src})`);
  const meta = [summary, level].filter(Boolean).join(' — ');
  if (meta) lines.push(meta);
  return lines.join('\n\n');
}

function extractAbilityScores() {
  const rows = Array.from(document.querySelectorAll('.ddbc-ability-summary')).map((box) => [
    txt(box.querySelector('.ddbc-ability-summary__label')),
    txt(box.querySelector('.ddbc-ability-summary__secondary')),
    txt(box.querySelector('.ddbc-ability-summary__primary')),
  ]);
  if (!rows.length) return '';
  return `## Ability Scores\n\n${mdTable(['Ability', 'Score', 'Modifier'], rows)}`;
}

function extractSavingThrows() {
  const rows = Array.from(document.querySelectorAll('.ddbc-saving-throws-summary__ability')).map((box) => {
    const abbr = txt(box.querySelector('abbr')).toUpperCase();
    const profEl = box.querySelector('[aria-label]');
    const prof = profEl ? profEl.getAttribute('aria-label') : '';
    const mod = txt(box.querySelector('.ddbc-saving-throws-summary__ability-modifier'));
    return [abbr, prof, mod];
  });
  if (!rows.length) return '';
  return `## Saving Throws\n\n${mdTable(['Ability', 'Proficiency', 'Modifier'], rows)}`;
}

function extractSkills() {
  const rows = Array.from(document.querySelectorAll('.ct-skills__item')).map((item) => {
    const profEl = item.querySelector('[aria-label]');
    const prof = profEl ? profEl.getAttribute('aria-label') : '';
    const stat = txt(item.querySelector('.ct-skills__col--stat'));
    const name = txt(item.querySelector('.ct-skills__col--skill'));
    const mod = txt(item.querySelector('.ct-skills__col--modifier'));
    return [name, stat, prof, mod];
  });
  if (!rows.length) return '';
  return `## Skills\n\n${mdTable(['Skill', 'Ability', 'Proficiency', 'Modifier'], rows)}`;
}

function extractSenses() {
  const lines = Array.from(document.querySelectorAll('.ct-subsection--senses [class*="styles_callout__"]'))
    .map((callout) => {
      const value = txt(callout.querySelector('[class*="styles_calloutValue__"]'));
      const label = txt(callout.querySelector('[class*="styles_calloutLabel__"]'));
      return label && value ? `- ${label}: ${value}` : '';
    })
    .filter(Boolean);
  if (!lines.length) return '';
  return `## Senses\n\n${lines.join('\n')}`;
}

function extractProficiencies() {
  const groups = Array.from(document.querySelectorAll('.ct-proficiency-groups__group'))
    .map((group) => {
      const label = txt(group.querySelector('.ct-proficiency-groups__group-label'));
      const items = Array.from(group.querySelectorAll('.ct-proficiency-groups__group-item'))
        .map((item) => txt(item).replace(/,\s*$/, ''))
        .filter(Boolean)
        .join(', ');
      return label && items ? `**${label}:** ${items}` : '';
    })
    .filter(Boolean);
  if (!groups.length) return '';
  return `## Proficiencies & Languages\n\n${groups.join('\n\n')}`;
}

function extractCombatSummary() {
  const lines = [];
  const ac = txt(document.querySelector('.ddbc-armor-class-box__value'));
  const init = txt(document.querySelector(".ct-combat__summary-group--initiative [class*='styles_numberDisplay__']"));
  if (ac) lines.push(`- Armor Class: ${ac}`);
  if (init) lines.push(`- Initiative: ${init}`);

  const hpItems = document.querySelectorAll('.ct-quick-info__health [class*="styles_item__"]');
  if (hpItems.length >= 4) {
    const current = txt(hpItems[0]).replace(/^Current/, '');
    const max = txt(hpItems[2]).replace(/^Max.*?(\d)/, '$1');
    const temp = txt(hpItems[3]).replace(/^Temp/, '');
    lines.push(`- Hit Points: ${current} / ${max}${temp && temp !== '--' ? ` (Temp: ${temp})` : ''}`);
  }

  const speedLabel = txt(document.querySelector('.ct-speed-box__heading'));
  const speedValue = txt(document.querySelector('.ct-speed-box__box-value'));
  if (speedValue) lines.push(`- Speed: ${speedValue}${speedLabel ? ` (${speedLabel})` : ''}`);

  const inspiration = document.querySelector('.ct-quick-info__inspiration');
  if (inspiration) {
    lines.push(`- Heroic Inspiration: ${/active|is-active|filled/i.test(inspiration.innerHTML) ? 'Yes' : txt(inspiration) ? 'Available' : 'No'}`);
  }

  if (!lines.length) return '';
  return `## Combat\n\n${lines.join('\n')}`;
}

function extractAttackName(row) {
  const label = txt(row.querySelector('.ddbc-combat-attack__label'));
  const meta = Array.from(row.querySelectorAll('.ddbc-combat-attack__meta-item')).map(txt).filter(Boolean).join(', ');
  return meta ? `${label} (${meta})` : label;
}

function extractAttackRange(row) {
  const value = txt(row.querySelector('.ddbc-combat-attack__range-value'));
  const label = txt(row.querySelector('.ddbc-combat-attack__range-label'));
  return label ? `${value} (${label})` : value;
}

function extractAttackTable() {
  const rows = Array.from(document.querySelectorAll("[class*='ddbc-combat-attack--item'], [class*='ddbc-combat-action-attack']"))
    .map((row) => [
      extractAttackName(row) || txt(row.querySelector('.ddbc-combat-attack__name')),
      extractAttackRange(row) || txt(row.querySelector('.ddbc-combat-attack__range')),
      txt(row.querySelector('.ddbc-combat-attack__action')),
      txt(row.querySelector('.ddbc-combat-attack__damage')),
      txt(row.querySelector('.ddbc-combat-attack__notes')),
    ])
    .filter((row) => row[0]);
  if (!rows.length) return '';
  return `### Attacks\n\n${mdTable(['Attack', 'Range', 'Hit / DC', 'Damage', 'Notes'], rows)}`;
}

function extractGroupHeader(group) {
  const header = group.querySelector('.ct-content-group__header-content');
  const nameEl = header.querySelector('.ct-equipment__container-name, .ct-inventory-item__name');
  const weightEl = header.querySelector('.ct-equipment__container-weight, .ct-inventory-item__weight');

  if (nameEl && weightEl) {
    const name = txt(nameEl);
    const capacityEl = weightEl.querySelector('.ct-equipment__container-weight-capacity');
    const capacity = txt(capacityEl);
    const weightNum = capacity ? txt(weightEl).replace(capacity, '').trim() : txt(weightEl);
    const weight = capacity ? `${weightNum} ${capacity}` : weightNum;
    return weight ? `${name} — ${weight}` : name;
  }

  return txt(header);
}

function extractContentGroups(root, excludeSelector) {
  const groups = Array.from(root.querySelectorAll('.ct-content-group'));
  if (!groups.length) {
    if (!excludeSelector) return htmlToMarkdown(root);
    const clone = root.cloneNode(true);
    clone.querySelectorAll(excludeSelector).forEach((el) => el.remove());
    return htmlToMarkdown(clone);
  }

  return groups
    .map((group) => {
      const header = extractGroupHeader(group);
      const body = htmlToMarkdown(group.querySelector('.ct-content-group__content') || group);
      return header ? `### ${header}\n\n${body}` : body;
    })
    .filter(Boolean)
    .join('\n\n');
}

function extractItemName(item) {
  const heading = txt(item.querySelector('.ct-inventory-item__heading'));
  const meta = [...new Set(Array.from(item.querySelectorAll('.ct-inventory-item__meta-item')).map(txt).filter(Boolean))].join(', ');
  return meta && meta !== heading ? `${heading} (${meta})` : heading;
}

function extractEquipment(root) {
  const groups = Array.from(root.querySelectorAll('.ct-content-group'));
  if (!groups.length) return '';

  return groups
    .map((group) => {
      const header = extractGroupHeader(group);
      const rows = Array.from(group.querySelectorAll('.ct-content-group__content .ct-inventory-item'))
        .map((item) => [
          extractItemName(item) || txt(item.querySelector('.ct-inventory-item__name')),
          txt(item.querySelector('.ct-inventory-item__weight')),
          txt(item.querySelector('.ct-inventory-item__quantity')),
          txt(item.querySelector('.ct-inventory-item__cost')),
          txt(item.querySelector('.ct-inventory-item__notes')),
        ])
        .filter((row) => row[0]);
      if (!rows.length) return '';
      return `### ${header}\n\n${mdTable(['Item', 'Weight', 'Qty', 'Cost', 'Notes'], rows)}`;
    })
    .filter(Boolean)
    .join('\n\n');
}

function currentTabKind() {
  const tab = document.querySelector("[class*='ct-primary-box__tab--']");
  return tab ? (tab.className.match(/ct-primary-box__tab--(\S+)/) || [])[1] || '' : '';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractActiveTab() {
  const tab = document.querySelector("[class*='ct-primary-box__tab--']");
  if (!tab) return '';

  const kind = currentTabKind();

  if (kind === 'actions') {
    const attacks = extractAttackTable();
    const rest = extractContentGroups(document.querySelector('.ct-actions') || tab, "[class*='styles_attackTable__']");
    return ['## Actions', attacks, rest].filter(Boolean).join('\n\n');
  }

  if (kind === 'equipment') {
    const body = extractEquipment(document.querySelector('.ct-equipment') || tab);
    return body ? `## Inventory\n\n${body}` : '';
  }

  const headingMap = { features: 'Features & Traits', description: 'Background', notes: 'Notes', extras: 'Extras' };
  const heading = headingMap[kind] || 'Details';
  const body = extractContentGroups(tab);
  return body ? `## ${heading}\n\n${body}` : '';
}

async function extractAllTabsMarkdown() {
  const buttons = Array.from(document.querySelectorAll('menu[class*="styles_tabs__"] button'));
  if (!buttons.length) return extractActiveTab();

  const originalKind = currentTabKind();
  const sections = [];
  const kindToButton = {};

  for (const button of buttons) {
    button.click();
    await sleep(150);
    const kind = currentTabKind();
    if (kind && !(kind in kindToButton)) kindToButton[kind] = button;
    const section = extractActiveTab();
    if (section) sections.push(section);
  }

  const restoreButton = kindToButton[originalKind] || buttons[0];
  restoreButton.click();
  await sleep(150);

  return sections.join('\n\n');
}

async function extractCharacterSheetMarkdown() {
  const sections = [
    extractHeader(),
    extractAbilityScores(),
    extractSavingThrows(),
    extractSkills(),
    extractSenses(),
    extractProficiencies(),
    extractCombatSummary(),
    await extractAllTabsMarkdown(),
  ];
  return sections.filter(Boolean).join('\n\n');
}

async function extractPageContent() {
  if (isCharacterSheet()) {
    try {
      const markdown = await extractCharacterSheetMarkdown();
      if (markdown) return { structured: true, markdown, title: document.title, url: globalThis.location.href };
    } catch (error) {
      console.error('DDBME: structured extraction failed, falling back', error);
    }
  }

  const article = document.querySelector('article, main, .content, .article-content');
  const html = article ? article.innerHTML : document.body.innerHTML;
  return { html, title: document.title, url: globalThis.location.href };
}

browser.runtime.onMessage.addListener((message) =>
  typeof message === 'object' && message !== null && message.type === MESSAGE_TYPES.EXTRACT_CONTENT
    ? Promise.resolve(extractPageContent())
    : false
);

console.log('DDBME content script loaded');
