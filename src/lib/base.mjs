/**
 * Subpath helper for GitHub Pages (BASE_PATH=/ginger-wiki) and root deployments (/).
 * Works in both Astro server rendering and Vite-bundled browser scripts.
 */

export const BASE = (import.meta.env?.BASE_URL || '/').replace(/\/+$/, '');

export function withBase(path = '/', base = BASE) {
	if (!path || /^(?:[a-z]+:|#|\/\/)/i.test(path)) return path;
	const cleanBase = (base || '').replace(/\/+$/, '');
	const cleanPath = path.startsWith('/') ? path : `/${path}`;
	if (!cleanBase || cleanPath === cleanBase || cleanPath.startsWith(`${cleanBase}/`)) {
		return cleanPath;
	}
	return `${cleanBase}${cleanPath}`;
}
