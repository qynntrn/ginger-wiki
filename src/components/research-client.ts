// Client-side interactions for /research:
// 1) Topic + genus + keyword filtering with URL sync (?topic=&genus=&q=)
// 2) "Hệ thống phân loại" smooth jump & highlight
// 3) "Gửi bài nghiên cứu" under-development dialog
// 4) Per-paper Share dialog with 1-click copy of the original paper URL

export {};

const root = document.getElementById('research-root') as HTMLElement | null;

if (root) {
	const cards = [...root.querySelectorAll<HTMLElement>('.paper-card')];
	const topicBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-topic-filter]')];
	const genusBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-genus-filter]')];
	const searchInput = root.querySelector<HTMLInputElement>('#research-search');
	const countEl = root.querySelector<HTMLElement>('#research-count');
	const emptyEl = root.querySelector<HTMLElement>('#research-empty');
	const resetBtn = root.querySelector<HTMLButtonElement>('#research-reset');
	const taxonomySection = root.querySelector<HTMLElement>('#research-taxonomy');
	const taxonomyJumpBtn = root.querySelector<HTMLAnchorElement>('#research-taxonomy-btn');

	// Dialogs
	const submitBtn = root.querySelector<HTMLButtonElement>('#research-submit-btn');
	const submitDialog = document.getElementById('research-submit-dialog') as HTMLDialogElement | null;
	const shareDialog = document.getElementById('research-share-dialog') as HTMLDialogElement | null;
	const shareTitleEl = document.getElementById('share-dialog-title') as HTMLElement | null;
	const shareInput = document.getElementById('share-dialog-url') as HTMLInputElement | null;
	const shareCopyBtn = document.getElementById('share-dialog-copy') as HTMLButtonElement | null;
	const shareStatusEl = document.getElementById('share-dialog-status') as HTMLElement | null;
	const shareOpenLink = document.getElementById('share-dialog-open') as HTMLAnchorElement | null;

	const params = new URLSearchParams(window.location.search);
	let activeTopic = params.get('topic') || 'all';
	let activeGenus = params.get('genus') || 'all';
	let query = (params.get('q') || '').trim().toLowerCase();

	if (searchInput && query) searchInput.value = params.get('q') || '';

	function _syncUrl() {
		const next = new URLSearchParams();
		if (activeTopic && activeTopic !== 'all') next.set('topic', activeTopic);
		if (activeGenus && activeGenus !== 'all') next.set('genus', activeGenus);
		const rawQ = searchInput?.value.trim() || '';
		if (rawQ) next.set('q', rawQ);
		const qs = next.toString();
		history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
	}

	function _setPillActive(btn: HTMLButtonElement, active: boolean) {
		btn.setAttribute('aria-pressed', String(active));
		btn.classList.toggle('bg-blue-600', active);
		btn.classList.toggle('border-blue-600', active);
		btn.classList.toggle('text-white', active);
		btn.classList.toggle('bg-white', !active);
		btn.classList.toggle('border-stone-200', !active);
		btn.classList.toggle('text-stone-700', !active);
	}

	function _applyFilters() {
		topicBtns.forEach((b) => _setPillActive(b, (b.dataset.topicFilter || 'all') === activeTopic));
		genusBtns.forEach((b) => _setPillActive(b, (b.dataset.genusFilter || 'all') === activeGenus));

		let visible = 0;
		for (const card of cards) {
			const topics = (card.dataset.topics || '').split(',').filter(Boolean);
			const genera = (card.dataset.genera || '').split(',').filter(Boolean);
			const hay = card.dataset.search || '';

			const okTopic = activeTopic === 'all' || topics.includes(activeTopic);
			const okGenus = activeGenus === 'all' || genera.includes(activeGenus);
			const okQuery = !query || hay.includes(query);
			const show = okTopic && okGenus && okQuery;

			card.classList.toggle('hidden', !show);
			if (show) visible++;
		}

		if (countEl) countEl.textContent = `${visible} / ${cards.length} bài`;
		if (emptyEl) emptyEl.classList.toggle('hidden', visible > 0);
		_syncUrl();
	}

	topicBtns.forEach((btn) => {
		btn.addEventListener('click', () => {
			activeTopic = btn.dataset.topicFilter || 'all';
			_applyFilters();
		});
	});

	genusBtns.forEach((btn) => {
		btn.addEventListener('click', () => {
			activeGenus = btn.dataset.genusFilter || 'all';
			_applyFilters();
		});
	});

	searchInput?.addEventListener('input', () => {
		query = searchInput.value.trim().toLowerCase();
		_applyFilters();
	});

	resetBtn?.addEventListener('click', () => {
		activeTopic = 'all';
		activeGenus = 'all';
		query = '';
		if (searchInput) searchInput.value = '';
		_applyFilters();
	});

	taxonomyJumpBtn?.addEventListener('click', (e) => {
		if (!taxonomySection) return;
		e.preventDefault();
		taxonomySection.scrollIntoView({ behavior: 'smooth', block: 'start' });
		taxonomySection.classList.add('ring-2', 'ring-blue-500');
		window.setTimeout(() => {
			taxonomySection.classList.remove('ring-2', 'ring-blue-500');
		}, 1200);
	});

	// Wire close buttons & backdrop clicks on both native <dialog> elements.
	for (const dialog of [submitDialog, shareDialog]) {
		if (!dialog) continue;
		dialog.querySelectorAll<HTMLButtonElement>('[data-close-dialog]').forEach((btn) => {
			btn.addEventListener('click', () => dialog.close());
		});
		dialog.addEventListener('click', (e) => {
			if (e.target === dialog) dialog.close();
		});
	}

	submitBtn?.addEventListener('click', () => {
		submitDialog?.showModal();
	});

	let copyResetTimer = 0;

	async function _copyText(text: string): Promise<boolean> {
		if (navigator.clipboard && window.isSecureContext) {
			try {
				await navigator.clipboard.writeText(text);
				return true;
			} catch {
				// Fallback below.
			}
		}
		if (!shareInput) return false;
		shareInput.focus();
		shareInput.select();
		try {
			return document.execCommand('copy');
		} catch {
			return false;
		}
	}

	root.querySelectorAll<HTMLButtonElement>('[data-share-btn]').forEach((btn) => {
		btn.addEventListener('click', () => {
			const url = btn.dataset.shareUrl || '';
			const title = btn.dataset.shareTitle || '';
			if (shareTitleEl) shareTitleEl.textContent = title;
			if (shareInput) shareInput.value = url;
			if (shareOpenLink) shareOpenLink.href = url;
			if (shareStatusEl) shareStatusEl.textContent = '';
			if (shareCopyBtn) shareCopyBtn.textContent = 'Sao chép link';
			shareDialog?.showModal();
		});
	});

	shareInput?.addEventListener('click', () => shareInput.select());

	shareCopyBtn?.addEventListener('click', async () => {
		const url = shareInput?.value || '';
		if (!url) return;
		const ok = await _copyText(url);
		if (shareStatusEl) {
			shareStatusEl.textContent = ok ? 'Đã sao chép đường dẫn bài báo gốc.' : 'Không thể tự sao chép — vui lòng nhấn Ctrl+C / Cmd+C.';
		}
		if (shareCopyBtn && ok) {
			shareCopyBtn.textContent = 'Đã sao chép!';
			window.clearTimeout(copyResetTimer);
			copyResetTimer = window.setTimeout(() => {
				shareCopyBtn.textContent = 'Sao chép link';
			}, 2000);
		}
	});

	_applyFilters();
}
