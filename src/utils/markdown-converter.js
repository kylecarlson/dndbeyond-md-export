import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

export function createMarkdownConverter({ linkStyle = 'absolute' } = {}) {
  const turndownService = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  turndownService.use(gfm);

  addAsideRule(turndownService);
  addTooltipRule(turndownService);
  addExternalLinkRule(turndownService, linkStyle);
  addListItemRule(turndownService);
  addRemoveNavigationRule(turndownService);
  addHeadingAnchorRule(turndownService);
  addStripNoiseRule(turndownService);

  return turndownService;
}

function addStripNoiseRule(turndownService) {
  turndownService.addRule('stripNoise', {
    filter: ['style', 'script', 'svg', 'noscript'],
    replacement() {
      return '';
    },
  });
}

function addAsideRule(turndownService) {
  turndownService.addRule('aside', {
    filter: 'aside',
    replacement(content) {
      const quoted = content
        .trim()
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
      return `\n\n${quoted}\n\n`;
    },
  });
}

function addTooltipRule(turndownService) {
  turndownService.addRule('tooltip', {
    filter: (node) => node.nodeName === 'A' && node.classList.contains('tooltip-hover'),
    replacement(content, node) {
      const href = node.getAttribute('href') || '';
      const tooltipHref = node.dataset.tooltipHref;
      return tooltipHref ? `[${content}](${href} "${tooltipHref}")` : `[${content}](${href})`;
    },
  });
}

function addExternalLinkRule(turndownService, linkStyle) {
  if (linkStyle === 'keep') return;

  turndownService.addRule('externalLink', {
    filter: (node) => {
      if (node.nodeName !== 'A') return false;
      if (node.classList.contains('tooltip-hover')) return false;
      const href = node.getAttribute('href') || '';
      return linkStyle === 'remove' ? href.startsWith('/') || href.startsWith('http') : href.startsWith('/');
    },
    replacement(content, node) {
      if (linkStyle === 'remove') return content;
      const href = node.getAttribute('href') || '';
      return `[${content}](https://www.dndbeyond.com${href})`;
    },
  });
}

function addListItemRule(turndownService) {
  turndownService.addRule('listItem', {
    filter: 'li',
    replacement(content, node, options) {
      const cleaned = content
        .replace(/^\n+/, '')
        .replace(/\n+$/, '\n')
        .replace(/\n/gm, '\n    ')
        .trimStart();

      const parent = node.parentNode;
      let prefix = `${options.bulletListMarker} `;

      if (parent?.nodeName === 'OL') {
        const start = parent.getAttribute('start');
        const index = Array.prototype.indexOf.call(parent.children, node);
        prefix = `${start ? Number(start) + index : index + 1}. `;
      }

      return prefix + cleaned + (node.nextSibling && !/\n$/.test(cleaned) ? '\n' : '');
    },
  });
}

function addRemoveNavigationRule(turndownService) {
  turndownService.addRule('removeNavigation', {
    filter: (node) => {
      if (node.nodeType !== 1) return false;
      const className = typeof node.className === 'string' ? node.className : '';
      const isNav = node.nodeName === 'NAV';
      const isBreadcrumb = node.getAttribute('role') === 'navigation';
      const hasNavClass = className.includes('breadcrumb') || className.includes('navigation') || className.includes('nav-');
      return isNav || isBreadcrumb || hasNavClass;
    },
    replacement() {
      return '';
    },
  });
}

function addHeadingAnchorRule(turndownService) {
  turndownService.addRule('headingAnchors', {
    filter: (node) => {
      if (!['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(node.nodeName)) return false;
      const firstChild = node.firstChild;
      return firstChild?.nodeName === 'A' && !!firstChild.getAttribute('href')?.startsWith('#');
    },
    replacement(content, node) {
      const level = Number.parseInt(node.nodeName.charAt(1), 10);
      const hashes = '#'.repeat(level);
      return `\n\n${hashes} ${node.textContent || ''}\n\n`;
    },
  });
}

function withHeaderAndSource(markdown, title, url) {
  let result = markdown;
  if (title) result = `# ${title}\n\n${result}`;
  if (url) result = `${result}\n\n---\n\n*Source: ${url}*`;
  return result.trim();
}

export function convertHtmlToMarkdown(html, title, url, options) {
  const markdown = createMarkdownConverter(options).turndown(html);
  return withHeaderAndSource(markdown, title, url);
}

export function formatStructuredMarkdown(markdown, title, url) {
  return withHeaderAndSource(markdown, title, url);
}
