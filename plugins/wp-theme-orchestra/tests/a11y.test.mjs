import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normaliseA11y } from '../skills/wp-theme-orchestra/scripts/lib/a11y.mjs';

const RAW = {
	success: true,
	data: {
		axeVersion: '4.12.1',
		counts: { inapplicable: 74, incomplete: 0, passes: 15, violations: 1 },
		incomplete: [],
		url: 'https://example.com/',
		violations: [{ id: 'color-contrast', impact: 'serious', nodes: [] }],
	},
	error: null,
};

test('normaliseA11y flattens the agent-browser envelope', () => {
	const result = normaliseA11y(RAW);

	assert.equal(result.ok, true);
	assert.equal(result.axeVersion, '4.12.1');
	assert.equal(result.violations.length, 1);
	assert.equal(result.violations[0].id, 'color-contrast');
	assert.equal(result.counts.violations, 1);
});

test('normaliseA11y carries the axe violation count even when the list is trimmed', () => {
	const trimmed = {
		success: true,
		data: { ...RAW.data, violations: [], counts: { violations: 3 } },
		error: null,
	};

	assert.equal(normaliseA11y(trimmed).counts.violations, 3);
});

test('normaliseA11y reports a failed audit instead of pretending it passed', () => {
	const result = normaliseA11y({ success: false, data: null, error: 'browser closed' });

	assert.equal(result.ok, false);
	assert.equal(result.error, 'browser closed');
	assert.deepEqual(result.violations, []);
});

test('normaliseA11y returns null when there is no audit at all', () => {
	assert.equal(normaliseA11y(null), null);
	assert.equal(normaliseA11y(''), null);
});

test('normaliseA11y survives a missing data block', () => {
	const result = normaliseA11y({ success: true, data: null, error: null });

	assert.equal(result.ok, false);
	assert.deepEqual(result.violations, []);
});
