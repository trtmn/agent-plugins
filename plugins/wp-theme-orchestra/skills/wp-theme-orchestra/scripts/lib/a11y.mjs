// Normalise `agent-browser a11y --json` output into a flat, stable contract.
//
// The raw CLI wraps axe results in `{ success, data, error }`, and `data` is
// null when the audit could not run. Downstream agents should not have to know
// that shape — and, more importantly, a failed audit must never be mistakable
// for a clean one.

/** @returns {{ok, error, axeVersion, counts, violations, incomplete}|null} */
export function normaliseA11y(raw) {
	if (!raw) return null;

	const envelope = typeof raw === 'string' ? safeParse(raw) : raw;
	if (!envelope || typeof envelope !== 'object') return null;

	const data = envelope.data && typeof envelope.data === 'object' ? envelope.data : null;

	if (!data) {
		return {
			ok: false,
			error: envelope.error || 'accessibility audit returned no data',
			axeVersion: null,
			counts: null,
			violations: [],
			incomplete: [],
		};
	}

	return {
		ok: envelope.success !== false && envelope.error == null,
		error: envelope.error || null,
		axeVersion: data.axeVersion || null,
		counts: data.counts || null,
		violations: Array.isArray(data.violations) ? data.violations : [],
		incomplete: Array.isArray(data.incomplete) ? data.incomplete : [],
	};
}

function safeParse(value) {
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}
