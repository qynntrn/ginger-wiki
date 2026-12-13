// Client-side filter for the Scientific Evidence Explorer on /industry.
const root = document.getElementById('industry-root') as HTMLElement | null;

if (root) {
	const cards = [...root.querySelectorAll<HTMLElement>('.evidence-card')];
	const sectionBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-section-filter]')];
	const sectorBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-sector-filter]')];
	const searchInput = root.querySelector<HTMLInputElement>('#evidence-search');
	const countEl = root.querySelector<HTMLElement>('#evidence-count');
	const emptyEl = root.querySelector<HTMLElement>('#evidence-empty');
	const resetBtn = root.querySelector<HTMLButtonElement>('#evidence-reset');

	const params = new URLSearchParams(window.location.search);
	let activeSection = params.get('section') || 'all';
	let activeSector = params.get('sector') || '';
	let query = (params.get('q') || '').trim().toLowerCase();

	if (searchInput && query) searchInput.value = params.get('q') || '';

	function syncUrl() {
		const p = new URLSearchParams();
		if (activeSection && activeSection !== 'all') p.set('section', activeSection);
		if (activeSector) p.set('sector', activeSector);
		const rawQ = searchInput?.value.trim() || '';
		if (rawQ) p.set('q', rawQ);
		const qs = p.toString();
		history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
	}

	function setBtnActive(btn: HTMLButtonElement, active: boolean) {
		btn.setAttribute('aria-pressed', String(active));
		btn.classList.toggle('bg-emerald-600', active);
		btn.classList.toggle('border-emerald-600', active);
		btn.classList.toggle('text-white', active);
		btn.classList.toggle('bg-stone-50', !active && btn.classList.contains('sci-btn'));
		btn.classList.toggle('bg-white', !active && btn.classList.contains('sector-btn'));
		btn.classList.toggle('border-stone-200', !active);
		btn.classList.toggle('text-stone-700', !active && btn.classList.contains('sci-btn'));
		btn.classList.toggle('text-stone-600', !active && btn.classList.contains('sector-btn'));
	}

	function apply() {
		sectionBtns.forEach((b) => setBtnActive(b, b.dataset.sectionFilter === activeSection));
		sectorBtns.forEach((b) => setBtnActive(b, b.dataset.sectorFilter === activeSector));

		let visible = 0;
		for (const card of cards) {
			const sections = (card.dataset.sections || '').split(',').filter(Boolean);
			const sectors = (card.dataset.sectors || '').split(',').filter(Boolean);
			const hay = card.dataset.search || '';

			const okSection = activeSection === 'all' || sections.includes(activeSection);
			const okSector = !activeSector || sectors.includes(activeSector);
			const okQuery = !query || hay.includes(query);
			const show = okSection && okSector && okQuery;

			card.classList.toggle('hidden', !show);
			if (show) visible++;
		}

		if (countEl) {
			countEl.innerHTML = `Đang hiển thị <span class="font-bold text-stone-900">${visible}</span> loài có tư liệu khoa học`;
		}
		if (emptyEl) emptyEl.classList.toggle('hidden', visible > 0);
		syncUrl();
	}

	sectionBtns.forEach((btn) => {
		btn.addEventListener('click', () => {
			activeSection = btn.dataset.sectionFilter || 'all';
			apply();
		});
	});

	sectorBtns.forEach((btn) => {
		btn.addEventListener('click', () => {
			const val = btn.dataset.sectorFilter || '';
			activeSector = activeSector === val ? '' : val;
			apply();
		});
	});

	searchInput?.addEventListener('input', () => {
		query = searchInput.value.trim().toLowerCase();
		apply();
	});

	resetBtn?.addEventListener('click', () => {
		activeSection = 'all';
		activeSector = '';
		query = '';
		if (searchInput) searchInput.value = '';
		apply();
	});

	apply();
}
