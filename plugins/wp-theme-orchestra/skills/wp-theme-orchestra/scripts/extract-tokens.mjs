#!/usr/bin/env node
/**
 * Extract a design system from a live page.
 *
 * Drives `agent-browser` — already a hard dependency — instead of shipping its
 * own Playwright stack. One open, one computed-style sweep per viewport, one
 * screenshot per viewport, then aggregate.
 *
 * Usage:
 *   node extract-tokens.mjs <url> [--out <dir>] [--viewports 390,768,1440]
 *
 * Writes into <out> (default ./.orchestra/score):
 *   design-tokens.json, section-map.md, component-inventory.md, fonts.json,
 *   screenshots/<name>-<width>.png
 *
 * Exit 0 on success, 1 on failure, 2 on bad usage. The JSON summary goes to
 * stdout; progress goes to stderr.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { buildScore } from './lib/score.mjs';
import { PROPERTY_MAP, ELEMENT_SELECTOR } from './lib/props.mjs';
import { mergeHarInto } from './lib/har.mjs';
import { captureText, codeSpanSafe, markdownSafe, safeTag, UNTRUSTED_BANNER } from './lib/untrusted.mjs';

const AB_TIMEOUT_MS = 90_000;

// A private browser session, scoped to this process. The default session is
// shared with every other agent on the machine, and a concurrent caller
// navigating it mid-sweep would silently swap the page we are measuring.
const SESSION = `wp-theme-orchestra-${process.pid}`;

const CENSUS_JS = `(() => {
  const PROPS = ${JSON.stringify(PROPERTY_MAP)};
  const SELECTOR = ${JSON.stringify(ELEMENT_SELECTOR)};

  const SKIP = new Set(['script','style','head','meta','link','title','noscript','template']);
  const out = [];

  for (const el of document.querySelectorAll(SELECTOR)) {
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag)) continue;
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (rect.width < 1 || rect.height < 1) continue;
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;

    const style = {};
    for (const pair of PROPS) style[pair[0]] = cs.getPropertyValue(pair[1]);

    out.push({
      tag,
      role: el.getAttribute('role'),
      cls: String(typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '').slice(0, 120),
      text: (el.innerText || '').trim().slice(0, 80),
      rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
      area: Math.round(rect.width * rect.height),
      style,
      headings: /^h[1-6]$/.test(tag),
      isButton: tag === 'button' || el.getAttribute('role') === 'button',
      isLink: tag === 'a',
      isInput: ['input','select','textarea'].includes(tag),
      isNav: el.closest('nav,header,[role=navigation]') !== null,
      isPara: ['p','li','td'].includes(tag)
    });
    if (out.length >= 4000) break;
  }

  const names = new Set(), fontFaces = [], mediaQueries = new Set();
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.style) {
        for (const p of rule.style) if (p.startsWith('--')) names.add(p);
        if (rule.type === CSSRule.FONT_FACE_RULE) {
          fontFaces.push({
            family: rule.style.getPropertyValue('font-family').replace(/['"]/g, ''),
            src: rule.style.getPropertyValue('src'),
            weight: rule.style.getPropertyValue('font-weight'),
            style: rule.style.getPropertyValue('font-style')
          });
        }
      }
      if (rule.media && rule.media.mediaText) mediaQueries.add(rule.media.mediaText);
      if (rule.cssRules) { try { walk(rule.cssRules); } catch (e) {} }
    }
  };

  let stylesheetErrors = 0;
  for (const sheet of document.styleSheets) {
    if (sheet.disabled) continue;
    try { walk(sheet.cssRules); } catch (e) { stylesheetErrors++; }
  }

  const root = getComputedStyle(document.documentElement);
  const customProps = {};
  for (const name of names) {
    const value = root.getPropertyValue(name).trim();
    if (value) customProps[name] = value;
  }

  // Walk down through wrapper elements until the children look like sections.
  // A page whose <main> holds a single layout div reads as one section
  // otherwise, and the section map becomes useless.
  const pathTo = (el) => {
    const parts = [];
    let node = el;
    while (node && node !== document.body && node.parentElement) {
      const index = [...node.parentElement.children].indexOf(node) + 1;
      parts.unshift(node.tagName.toLowerCase() + ':nth-child(' + index + ')');
      node = node.parentElement;
    }
    return ['body', ...parts].join(' > ');
  };

  const describeSection = (el) => {
    const rect = el.getBoundingClientRect();
    if (rect.height < 40) return null;
    const heading = el.querySelector('h1,h2,h3');
    return {
      tag: el.tagName.toLowerCase(),
      selector: pathTo(el),
      y: Math.round(rect.y),
      h: Math.round(rect.height),
      background: getComputedStyle(el).backgroundColor,
      heading: heading ? heading.innerText.trim().slice(0, 120) : null
    };
  };

  let sectionRoot = document.querySelector('main') || document.body;
  let sections = [];
  for (let depth = 0; depth < 3; depth++) {
    sections = [...sectionRoot.children].map(describeSection).filter(Boolean);
    if (sections.length >= 2) break;
    if (!sectionRoot.children.length) break;
    sectionRoot = sectionRoot.children[0];
  }

  const containers = [...document.querySelectorAll('main,article,section,div')].map((el) => {
    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      width: Math.round(rect.width),
      area: Math.round(rect.width * rect.height),
      maxWidth: cs.maxWidth,
      centered: Math.abs((rect.left + rect.right) / 2 - window.innerWidth / 2) < 2
    };
  }).filter((c) => c.width >= 320 && c.area > 50000 && (c.maxWidth !== 'none' || c.centered));

  return JSON.stringify({
    url: location.href, title: document.title,
    viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
    rootFontSize: parseFloat(root.fontSize),
    elements: out, customProps, fontFaces,
    mediaQueries: [...mediaQueries], sections, containers, stylesheetErrors,
    sectionRoot: pathTo(sectionRoot)
  });
})()`;

function log(message) {
	process.stderr.write(`  ${message}\n`);
}

function ab(args, { allowFailure = false } = {}) {
	try {
		return execFileSync('agent-browser', ['--session', SESSION, ...args], {
			encoding: 'utf8',
			timeout: AB_TIMEOUT_MS,
			stdio: ['ignore', 'pipe', 'pipe'],
		});
	} catch (err) {
		if (allowFailure) return '';
		throw new Error(`agent-browser ${args[0]} failed: ${err.message}`);
	}
}

/** `agent-browser eval` prints a JSON-encoded string holding JSON-encoded output. */
function censusEval() {
	const raw = ab(['eval', CENSUS_JS]).trim();
	let value = raw;
	for (let i = 0; i < 3 && typeof value === 'string'; i++) {
		try {
			value = JSON.parse(value);
		} catch {
			break;
		}
	}
	return value;
}

function parseArgs(argv) {
	const args = { url: null, out: './.orchestra/score', viewports: [390, 768, 1440] };
	const positional = [];

	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === '--out') args.out = argv[++i];
		else if (argv[i] === '--viewports') args.viewports = argv[++i].split(',').map(Number).filter(Boolean);
		else positional.push(argv[i]);
	}

	args.url = positional[0];
	return args;
}

function viewportName(width) {
	if (width <= 480) return 'mobile';
	if (width <= 900) return 'tablet';
	return 'desktop';
}

function renderSectionMap(censusByViewport, url) {
	const lines = [
		`# Section map`,
		'',
		UNTRUSTED_BANNER,
		'',
		`Extracted from ${captureText(url, 300)}`,
		'',
	];

	for (const [name, census] of Object.entries(censusByViewport)) {
		lines.push(`## ${name} (${census.viewport.w}px)`, '');
		(census.sections || []).forEach((section, i) => {
			// Every value here comes from the page. Flatten it to one line, then
			// escape for Markdown — JSON.stringify quotes for JSON and leaves
			// `<`, backticks and brackets intact, which is not a Markdown
			// sanitiser. The tag must also be a real element name.
			const heading = markdownSafe(captureText(section.heading, 120));
			const label = heading ? ` — "${heading}"` : '';
			// Inside backticks, so it must carry no backtick of its own —
			// backslash escaping does not apply inside a code span.
			const background = codeSpanSafe(captureText(section.background, 60));
			const tag = safeTag(section.tag);
			lines.push(`${i + 1}. \`${tag}\` ${Number(section.h) || 0}px tall, background \`${background}\`${label}`);
		});
		lines.push('');
	}

	return `${lines.join('\n')}\n`;
}

function renderComponentInventory(elements) {
	const groups = new Map();
	const bump = (name) => groups.set(name, (groups.get(name) || 0) + 1);

	for (const el of elements) {
		if (el.isButton) bump('button');
		else if (el.isInput) bump('input');
		else if (el.isLink && !el.isNav) bump('link');
		else if (el.tag === 'nav') bump('navigation');
		else if (el.headings) bump(`heading (${el.tag})`);
	}

	const target = {
		button: '`core/button`',
		input: 'custom block or form plugin',
		link: 'inline link',
		navigation: '`core/navigation`',
	};

	// Same columns the analyst is asked to extend, so this file is a starting
	// point rather than something to discard. Only the default variant can be
	// observed from a static census; hover and focus states are not visible.
	const rows = ['# Component inventory', '', UNTRUSTED_BANNER, '', '| Component | Variants | Realised as |', '|---|---|---|'];
	for (const [name, count] of groups) {
		rows.push(`| ${name} | default (×${count}) | ${target[name] || (name.startsWith('heading') ? '`core/heading`' : 'pattern')} |`);
	}

	return `${rows.join('\n')}\n`;
}

function main() {
	const args = parseArgs(process.argv.slice(2));
	if (!args.url) {
		process.stderr.write('usage: extract-tokens.mjs <url> [--out <dir>] [--viewports 390,768,1440]\n');
		process.exit(2);
	}

	const outDir = resolve(args.out);
	const shotsDir = join(outDir, 'screenshots');
	mkdirSync(shotsDir, { recursive: true });

	// Capture every response body as well as the DOM. A stylesheet served from
	// another origin is invisible to `document.styleSheets`, so without the HAR
	// a CDN's @font-face rules and custom properties never reach the score.
	const rawDir = join(outDir, 'raw');
	mkdirSync(rawDir, { recursive: true });
	const harPath = join(rawDir, 'network.har');
	const harStarted = ab(['network', 'har', 'start', '--content', 'all'], { allowFailure: true });
	if (!harStarted.trim()) process.stderr.write('  note: HAR capture unavailable; cross-origin CSS will be missed\n');

	log(`opening ${args.url}`);
	ab(['open', args.url]);

	const censusByViewport = {};
	for (const width of args.viewports) {
		const name = viewportName(width);
		log(`sweeping ${name} (${width}px)`);
		ab(['set', 'viewport', String(width), '900']);
		ab(['wait', '1200'], { allowFailure: true });

		const census = censusEval();
		if (!census || !Array.isArray(census.elements)) throw new Error(`census returned nothing at ${width}px`);
		censusByViewport[name] = census;

		// Full-page, not viewport: a hero-only capture cannot answer "what are
		// the sections, in order" or "where is the rhythm".
		ab(['screenshot', '--full', join(shotsDir, `${name}-${width}.png`)], { allowFailure: true });
	}

	ab(['network', 'har', 'stop', harPath], { allowFailure: true });

	let primary = censusByViewport.desktop || Object.values(censusByViewport)[0];
	try {
		primary = mergeHarInto(primary, JSON.parse(readFileSync(harPath, 'utf8')));
	} catch {
		process.stderr.write('  note: no HAR written; cross-origin fonts and tokens may be missing\n');
	}

	const sectionShotsDir = join(shotsDir, 'sections');
	mkdirSync(sectionShotsDir, { recursive: true });

	for (const [index, section] of (primary.sections || []).slice(0, 12).entries()) {
		if (!section.selector) continue;
		const label = String(index + 1).padStart(2, '0');
		ab(['screenshot', section.selector, join(sectionShotsDir, `${label}.png`)], { allowFailure: true });
	}

	const viewports = args.viewports.map((width) => ({ name: viewportName(width), width, height: 900 }));

	const score = buildScore(primary, { url: args.url, viewports });

	writeFileSync(join(outDir, 'design-tokens.json'), `${JSON.stringify(score, null, 2)}\n`);
	writeFileSync(join(outDir, 'section-map.md'), renderSectionMap(censusByViewport, args.url));
	writeFileSync(join(outDir, 'component-inventory.md'), renderComponentInventory(primary.elements));
	writeFileSync(join(outDir, 'fonts.json'), `${JSON.stringify({ families: score.typography.families, warnings: [] }, null, 2)}\n`);

	process.stdout.write(
		`${JSON.stringify(
			{
				ok: true,
				out: outDir,
				url: args.url,
				colors: Object.keys(score.color).length,
				typeSteps: score.typography.scale.length,
				spacingBase: score.spacing.base,
				layout: score.layout,
				screenshots: args.viewports.map((width) => join(shotsDir, `${viewportName(width)}-${width}.png`)),
				warnings: score.meta.warnings,
			},
			null,
			2
		)}\n`
	);
}

/** Close this run's private browser session; nothing else uses it. */
function cleanup() {
	try {
		execFileSync('agent-browser', ['--session', SESSION, 'close'], { stdio: 'ignore', timeout: 15_000 });
	} catch {
		/* already gone */
	}
}

try {
	main();
	cleanup();
} catch (err) {
	cleanup();
	process.stderr.write(`ERROR: ${err.message}\n`);
	process.stdout.write(`${JSON.stringify({ ok: false, error: err.message })}\n`);
	process.exit(1);
}
