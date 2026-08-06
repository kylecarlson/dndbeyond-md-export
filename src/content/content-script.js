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

function extractAttackDamage(row) {
  const damageEl = row.querySelector('.ddbc-combat-attack__damage');
  if (!damageEl) return '';
  const values = Array.from(damageEl.querySelectorAll('.ddbc-damage__value')).map(txt).filter(Boolean);
  if (values.length < 2) return txt(damageEl);
  return damageEl.querySelector('.ddbc-damage--versatile')
    ? `${values[0]} (${values[1]} versatile)`
    : values.join(' + ');
}

function extractAttackTable() {
  const rows = Array.from(document.querySelectorAll("[class*='ddbc-combat-attack--item'], [class*='ddbc-combat-action-attack']"))
    .map((row) => [
      extractAttackName(row) || txt(row.querySelector('.ddbc-combat-attack__name')),
      extractAttackRange(row) || txt(row.querySelector('.ddbc-combat-attack__range')),
      txt(row.querySelector('.ddbc-combat-attack__action')),
      extractAttackDamage(row),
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

function extractDescriptionList(contentEl) {
  const items = Array.from(contentEl.querySelectorAll('[role="listitem"]'));
  if (!items.length) return null;
  const rows = items
    .map((item) => [txt(item.querySelector('p:first-child')), txt(item.querySelector('p:last-child'))])
    .filter((row) => row[0]);
  if (!rows.length) return null;
  return mdTable(['Field', 'Value'], rows);
}

function extractLabelValueGrid(contentEl) {
  if (!contentEl) return null;
  const leaves = Array.from(contentEl.children);
  if (leaves.length < 4 || leaves.length % 2 !== 0) return null;
  const allSimple = leaves.every((el) => !el.querySelector('table, .ct-content-group, ul, ol'));
  if (!allSimple) return null;

  const rows = [];
  for (let i = 0; i < leaves.length; i += 2) {
    const label = txt(leaves[i]);
    if (!label) return null;
    rows.push([label, txt(leaves[i + 1])]);
  }
  return mdTable(['Field', 'Value'], rows);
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
      const contentEl = group.querySelector('.ct-content-group__content') || group;
      const body = extractDescriptionList(contentEl) || extractLabelValueGrid(contentEl) || htmlToMarkdown(contentEl);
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

function extractCurrency(root) {
  const items = Array.from(root.querySelectorAll('.ct-currency-button__currency [role="listitem"]'));
  const parts = items.map((item) => item.getAttribute('aria-label')).filter(Boolean);
  return parts.length ? `**Currency:** ${parts.join(', ')}` : '';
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

function extractLimitedUse(node) {
  const total = node.querySelectorAll('.ct-slot-manager__slot').length;
  const used = node.querySelectorAll('.ct-slot-manager__slot--used').length;
  const reset = txt(node.querySelector('.ct-feature-snippet__limited-use-reset'));
  return total ? `*Uses: ${total - used}/${total}${reset ? ` (recharges on ${reset})` : ''}*` : '';
}

function extractFeatureSnippet(snippet) {
  const heading = txt(snippet.querySelector('.ct-feature-snippet__heading'));
  const body = htmlToMarkdown(snippet.querySelector('.ct-feature-snippet__content'));
  const limitedUseEl = snippet.querySelector('.ct-feature-snippet__limited-use');
  const uses = limitedUseEl ? extractLimitedUse(limitedUseEl) : '';
  return [heading ? `**${heading}**` : '', body, uses].filter(Boolean).join('\n\n');
}

function extractTraitSnippet(snippet) {
  const headingEl = snippet.querySelector('[class*="styles_heading__"]');
  const name = headingEl ? spellNameText(headingEl) : '';
  const reference = txt(snippet.querySelector('[class*="styles_reference__"]'));
  const contentEl = snippet.querySelector('[class*="styles_content__"]');
  const body = contentEl ? htmlToMarkdown(contentEl) : '';

  const choices = Array.from(snippet.querySelectorAll('.ct-feature-snippet__choice')).map(txt).filter(Boolean);
  const limitedUseEl = snippet.querySelector('.ct-feature-snippet__limited-use');
  const uses = limitedUseEl ? extractLimitedUse(limitedUseEl) : '';

  const title = name ? `**${name}**${reference ? ` (${reference})` : ''}` : '';
  const extra = [choices.join(', '), uses].filter(Boolean).join('\n\n');
  return [title, body, extra].filter(Boolean).join('\n\n');
}

function extractClassDetail(detail) {
  const name = txt(detail.querySelector('.ct-class-detail__name'));
  const snippets = Array.from(detail.querySelectorAll('.ct-class-detail__features [class*="ct-feature-snippet--"]'))
    .map(extractTraitSnippet)
    .filter(Boolean);
  if (!snippets.length) return '';
  return [name ? `#### ${name}` : '', snippets.join('\n\n')].filter(Boolean).join('\n\n');
}

function extractFeatureGroup(group) {
  const header = txt(group.querySelector('.ct-content-group__header-content'));
  const contentEl = group.querySelector('.ct-content-group__content');
  if (!contentEl) return '';

  const classDetails = Array.from(contentEl.querySelectorAll('.ct-class-detail'));
  let body;
  if (classDetails.length) {
    body = classDetails.map(extractClassDetail).filter(Boolean).join('\n\n');
  } else {
    const snippets = Array.from(contentEl.querySelectorAll('[class*="ct-feature-snippet--"]'));
    body = snippets.length
      ? snippets.map(extractTraitSnippet).filter(Boolean).join('\n\n')
      : htmlToMarkdown(contentEl);
  }
  if (!body) return '';
  return header ? `### ${header}\n\n${body}` : body;
}

function extractFeaturesTab() {
  const root = document.querySelector('.ct-features');
  if (!root) return '';
  const sections = Array.from(root.querySelectorAll('.ct-content-group')).map(extractFeatureGroup).filter(Boolean);
  return sections.length ? `## Features & Traits\n\n${sections.join('\n\n')}` : '';
}

function spellNameText(nameEl) {
  return Array.from(nameEl.childNodes)
    .filter((node) => node.nodeType === 3)
    .map((node) => node.textContent)
    .join('')
    .trim();
}

function extractSpellSummary(el) {
  const nameEl = el.querySelector('.styles_spellName__wX3ll') || el;
  const name = spellNameText(nameEl);
  const level = txt(nameEl.querySelector('.styles_level__yuVR8'));
  const legacy = txt(nameEl.querySelector('.styles_legacy__hyrw1')).replace(/^•\s*/, '');
  const label = [name, level].filter(Boolean).join(' ');
  return legacy ? `${label} • ${legacy}` : label;
}

function extractActionSection(section) {
  const heading = txt(section.querySelector("[class*='styles_sectionHeading__']"));
  const basicActions = Array.from(section.querySelectorAll('.ct-basic-actions__action'))
    .map((el) => txt(el).replace(/,\s*$/, ''))
    .filter(Boolean);
  if (basicActions.length) return `**${heading}:** ${basicActions.join(', ')}`;
  const spells = Array.from(section.querySelectorAll('.ct-feature-snippet__spell')).map(extractSpellSummary).filter(Boolean);
  if (spells.length) return `**${heading}:** ${spells.join(', ')}`;
  return '';
}

function extractActionsTab() {
  const attacks = extractAttackTable();
  const lists = Array.from(document.querySelectorAll(".ct-actions [class*='styles_actionsList__']"));
  const groups = lists
    .map((list) => {
      const label = txt(list.querySelector("[class*='styles_heading__']")).split('•')[0].trim();
      const parts = [];
      Array.from(list.querySelectorAll("[class*='styles_section__']")).forEach((section) => {
        const text = extractActionSection(section);
        if (text) parts.push(text);
      });
      Array.from(list.querySelectorAll("[class*='styles_activatable__']")).forEach((activatable) => {
        const snippet = activatable.querySelector('.ct-feature-snippet');
        const text = snippet ? extractFeatureSnippet(snippet) : '';
        if (text) parts.push(text);
      });
      if (!parts.length) return '';
      return label && label !== 'Actions' ? `### ${label}\n\n${parts.join('\n\n')}` : parts.join('\n\n');
    })
    .filter(Boolean);
  return ['## Actions', attacks, ...groups].filter(Boolean).join('\n\n');
}

function extractSpellName(spellEl) {
  const nameEl = spellEl.querySelector('.styles_spellName__wX3ll');
  const name = nameEl ? spellNameText(nameEl) : txt(spellEl.querySelector('.ct-spells-spell__label'));
  const meta = Array.from(spellEl.querySelectorAll('.ct-spells-spell__meta-item')).map(txt).filter(Boolean).join(', ');
  return meta ? `${name} (${meta})` : name;
}

function extractSpellHitDc(spellEl) {
  const el = spellEl.querySelector('.ct-spells-spell__attacking');
  if (!el) return '';
  const save = el.querySelector('.ct-spells-spell__save');
  if (!save) return txt(el);
  const label = txt(save.querySelector('.ct-spells-spell__save-label')).toUpperCase();
  const value = txt(save.querySelector('.ct-spells-spell__save-value'));
  return [label, value].filter(Boolean).join(' ');
}

function extractSpellRow(spellEl) {
  return [
    txt(spellEl.querySelector('.ct-spells-spell__action')),
    extractSpellName(spellEl),
    txt(spellEl.querySelector('.ct-spells-spell__activation')),
    txt(spellEl.querySelector('.ct-spells-spell__range')),
    extractSpellHitDc(spellEl),
    txt(spellEl.querySelector('.ct-spells-spell__damage')),
    txt(spellEl.querySelector('.ct-spells-spell__notes')),
  ];
}

function extractSpellSlots(levelGroup) {
  const manager = levelGroup.querySelector('.ct-spells-level-casting__slot-group-manager');
  if (!manager) return '';
  const total = manager.querySelectorAll('.ct-slot-manager__slot').length;
  const used = manager.querySelectorAll('.ct-slot-manager__slot--used').length;
  const label = txt(levelGroup.querySelector('.ct-spells-level-casting__slot-group-label')) || 'Slots';
  return total ? `*${label}: ${total - used}/${total}*` : '';
}

function extractSpellsTab() {
  const groups = Array.from(document.querySelectorAll('.ct-spells .ct-content-group'));
  const sections = groups
    .map((group) => {
      const heading = txt(group.querySelector('.ct-content-group__header-content'));
      const levelGroup = group.querySelector('.ct-spells-level') || group;
      const rows = Array.from(levelGroup.querySelectorAll('.ct-spells-spell')).map(extractSpellRow).filter((row) => row[1]);
      if (!rows.length) return '';
      const slots = extractSpellSlots(levelGroup);
      const table = mdTable(['Cast', 'Spell', 'Time', 'Range', 'Hit / DC', 'Effect', 'Notes'], rows);
      return [heading ? `### ${heading}` : '', slots, table].filter(Boolean).join('\n\n');
    })
    .filter(Boolean);
  return sections.length ? `## Spells\n\n${sections.join('\n\n')}` : '';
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
    return extractActionsTab();
  }

  if (kind === 'spells') {
    return extractSpellsTab();
  }

  if (kind === 'equipment') {
    const equipmentRoot = document.querySelector('.ct-equipment') || tab;
    const parts = [extractCurrency(equipmentRoot), extractEquipment(equipmentRoot)].filter(Boolean);
    return parts.length ? `## Inventory\n\n${parts.join('\n\n')}` : '';
  }

  if (kind === 'features') {
    return extractFeaturesTab();
  }

  const headingMap = { description: 'Background', notes: 'Notes', extras: 'Extras' };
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
