/**
 * Client-side controller for the /community 3-step species submission wizard.
 * Handles step navigation, validation, canvas image optimization, live SpeciesCard preview,
 * and multipart upload to the Cloudflare Worker endpoint.
 */
import {
	ALLOWED_IMAGE_TYPES,
	MAX_IMAGE_BYTES,
	APPLICATION_OPTIONS,
	validateSubmission,
} from '../lib/community-submission.mjs';

const MAX_UPLOAD_WIDTH = 1200;
const JPEG_QUALITY = 0.85;

function _formatBytes(bytes: number): string {
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Resize large photos in-browser so R2 uploads stay fast and lightweight. */
async function _compressImage(file: File): Promise<File> {
	if (!file.type.startsWith('image/')) return file;
	const bitmap = await createImageBitmap(file).catch(() => null);
	if (!bitmap) return file;

	try {
		const scale = bitmap.width > MAX_UPLOAD_WIDTH ? MAX_UPLOAD_WIDTH / bitmap.width : 1;
		const width = Math.max(1, Math.round(bitmap.width * scale));
		const height = Math.max(1, Math.round(bitmap.height * scale));
		if (scale === 1 && file.size <= 400 * 1024) return file;

		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return file;
		ctx.drawImage(bitmap, 0, 0, width, height);

		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
		);
		if (!blob || blob.size >= file.size) return file;
		const baseName = file.name.replace(/\.[^.]+$/, '') || 'species';
		return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
	} finally {
		bitmap.close();
	}
}

export function initCommunityWizard(): void {
	const root = document.getElementById('community-wizard');
	const form = document.getElementById('community-form') as HTMLFormElement | null;
	if (!root || !form) return;

	const apiUrl = (root.dataset.apiUrl || '').trim();
	const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-step-panel]'));
	const triggers = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-step-trigger]'));
	const prevBtn = document.getElementById('wizard-prev') as HTMLButtonElement | null;
	const nextBtn = document.getElementById('wizard-next') as HTMLButtonElement | null;
	const submitBtn = document.getElementById('wizard-submit') as HTMLButtonElement | null;
	const submitLabel = document.getElementById('wizard-submit-label');
	const errorBox = document.getElementById('wizard-error');
	const errorText = document.getElementById('wizard-error-text');
	const successPanel = document.getElementById('wizard-success');
	const successImg = document.getElementById('success-r2-img') as HTMLImageElement | null;
	const successPrLink = document.getElementById('success-pr-link') as HTMLAnchorElement | null;
	const successResetBtn = document.getElementById('success-reset-btn');

	// Photo elements
	const dropzone = document.getElementById('photo-dropzone');
	const fileInput = document.getElementById('field-photo') as HTMLInputElement | null;
	const photoPlaceholder = document.getElementById('photo-placeholder');
	const photoPreviewWrap = document.getElementById('photo-preview-wrap');
	const photoPreviewImg = document.getElementById('photo-preview-img') as HTMLImageElement | null;
	const photoFileMeta = document.getElementById('photo-file-meta');
	const photoClearBtn = document.getElementById('photo-clear-btn');

	// Preview card elements
	const previewCardImg = document.getElementById('preview-card-img') as HTMLImageElement | null;
	const previewCardEmpty = document.getElementById('preview-card-empty');
	const previewCardTitle = document.getElementById('preview-card-title');
	const previewCardLatin = document.getElementById('preview-card-latin');
	const previewCardBlurb = document.getElementById('preview-card-blurb');
	const previewCardTraits = document.getElementById('preview-card-traits');
	const previewCardUses = document.getElementById('preview-card-uses');

	let currentStep = 1;
	let selectedFile: File | null = null;
	let previewObjectUrl: string | null = null;

	const _showGlobalError = (msg: string) => {
		if (!errorBox || !errorText) return;
		errorText.textContent = msg;
		errorBox.classList.remove('hidden');
		errorBox.classList.add('flex');
	};

	const _clearGlobalError = () => {
		if (!errorBox) return;
		errorBox.classList.add('hidden');
		errorBox.classList.remove('flex');
	};

	const _setFieldError = (field: string, msg = '') => {
		const el = root.querySelector<HTMLElement>(`[data-error-for="${field}"]`);
		if (!el) return;
		el.textContent = msg;
		el.classList.toggle('hidden', !msg);
	};

	const _clearAllFieldErrors = () => {
		root.querySelectorAll<HTMLElement>('[data-error-for]').forEach((el) => {
			el.textContent = '';
			el.classList.add('hidden');
		});
	};

	const _readFormPayload = () => {
		const fd = new FormData(form);
		return {
			commonNameVi: String(fd.get('commonNameVi') || ''),
			name: String(fd.get('name') || ''),
			commonNameEn: String(fd.get('commonNameEn') || ''),
			genus: String(fd.get('genus') || ''),
			imageCredit: String(fd.get('imageCredit') || ''),
			height: String(fd.get('height') || ''),
			diameter: String(fd.get('diameter') || ''),
			size: fd.getAll('size').map(String),
			growthHabit: fd.getAll('growthHabit').map(String),
			climate: fd.getAll('climate').map(String),
			regions: String(fd.get('regions') || ''),
			applicationTags: fd.getAll('applicationTags').map(String),
			floweringMonths: fd.getAll('floweringMonths').map(String),
			seoDescription: String(fd.get('seoDescription') || ''),
			descriptionBody: String(fd.get('descriptionBody') || ''),
			contributorName: String(fd.get('contributorName') || ''),
			website: String(fd.get('website') || ''),
		};
	};

	const _updatePreviewCard = () => {
		const p = _readFormPayload();
		if (previewCardTitle) {
			previewCardTitle.textContent = p.commonNameVi.trim() || p.name.trim() || 'Tên loài tiếng Việt';
		}
		if (previewCardLatin) {
			previewCardLatin.textContent = p.name.trim() || p.commonNameEn.trim() || 'Tên khoa học';
		}
		if (previewCardBlurb) {
			previewCardBlurb.textContent = p.seoDescription.trim() || 'Mô tả ngắn sẽ hiển thị tại đây.';
		}
		if (previewCardTraits) {
			const traits = [
				p.height.trim() ? `Cao ${p.height.trim()}` : '',
				p.diameter.trim() ? `Ø ${p.diameter.trim()}` : '',
				p.genus.trim() ? `Chi ${p.genus.trim()}` : '',
			].filter(Boolean);
			previewCardTraits.textContent = traits.join(' · ');
		}
		if (previewCardUses) {
			previewCardUses.innerHTML = '';
			for (const tag of p.applicationTags) {
				const opt = APPLICATION_OPTIONS.find((o) => o.key === tag);
				if (!opt) continue;
				const chip = document.createElement('span');
				chip.className = 'rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800';
				chip.textContent = opt.label;
				previewCardUses.appendChild(chip);
			}
		}
		if (previewCardImg && previewCardEmpty) {
			if (previewObjectUrl) {
				previewCardImg.src = previewObjectUrl;
				previewCardImg.classList.remove('hidden');
				previewCardEmpty.classList.add('hidden');
			} else {
				previewCardImg.classList.add('hidden');
				previewCardEmpty.classList.remove('hidden');
			}
		}
	};

	const _validateStep = (step: number): boolean => {
		_clearAllFieldErrors();
		_clearGlobalError();

		const payload = _readFormPayload();
		const { errors } = validateSubmission(payload);

		if (step === 1) {
			let ok = true;
			if (!selectedFile) {
				_setFieldError('photo', 'Vui lòng chọn một ảnh chụp rõ nét của loài.');
				ok = false;
			}
			for (const key of ['commonNameVi', 'name', 'genus']) {
				if (errors[key]) {
					_setFieldError(key, errors[key]);
					ok = false;
				}
			}
			return ok;
		}

		if (step === 3) {
			if (errors.seoDescription) {
				_setFieldError('seoDescription', errors.seoDescription);
				return false;
			}
		}

		return true;
	};

	const _renderStep = (step: number) => {
		currentStep = step;
		panels.forEach((panel) => {
			const n = Number(panel.dataset.stepPanel);
			panel.classList.toggle('hidden', n !== step);
		});

		triggers.forEach((btn) => {
			const n = Number(btn.dataset.stepTrigger);
			const badge = root.querySelector<HTMLElement>(`[data-step-badge="${n}"]`);
			const active = n === step;
			const done = n < step;

			btn.setAttribute('aria-current', active ? 'step' : 'false');
			btn.className = active
				? 'flex w-full items-center gap-2.5 rounded-2xl border border-emerald-600 bg-emerald-50 px-3 py-3 text-left transition-colors sm:px-4'
				: done
					? 'flex w-full items-center gap-2.5 rounded-2xl border border-emerald-200 bg-white px-3 py-3 text-left transition-colors hover:border-emerald-400 sm:px-4'
					: 'flex w-full items-center gap-2.5 rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-left transition-colors hover:border-stone-300 sm:px-4';

			if (badge) {
				badge.textContent = done ? '✓' : String(n);
				badge.className = active || done
					? 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white'
					: 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-stone-200 text-xs font-bold text-stone-700';
			}
		});

		if (prevBtn) prevBtn.classList.toggle('invisible', step === 1);
		if (nextBtn) {
			const hideNext = step === 3;
			nextBtn.hidden = hideNext;
			nextBtn.classList.toggle('hidden', hideNext);
			nextBtn.classList.toggle('inline-flex', !hideNext);
		}
		if (submitBtn) {
			const showSubmit = step === 3;
			submitBtn.hidden = !showSubmit;
			submitBtn.classList.toggle('hidden', !showSubmit);
			submitBtn.classList.toggle('inline-flex', showSubmit);
		}

		if (step === 3) _updatePreviewCard();
	};

	const _setPhotoFile = (file: File | null) => {
		_setFieldError('photo', '');
		if (previewObjectUrl) {
			URL.revokeObjectURL(previewObjectUrl);
			previewObjectUrl = null;
		}
		if (!file) {
			selectedFile = null;
			if (fileInput) fileInput.value = '';
			photoPlaceholder?.classList.remove('hidden');
			photoPreviewWrap?.classList.add('hidden');
			_updatePreviewCard();
			return;
		}
		if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
			_setFieldError('photo', 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.');
			return;
		}
		if (file.size > MAX_IMAGE_BYTES) {
			_setFieldError('photo', 'Dung lượng ảnh vượt quá 5 MB. Vui lòng chọn ảnh nhẹ hơn.');
			return;
		}

		selectedFile = file;
		previewObjectUrl = URL.createObjectURL(file);
		if (photoPreviewImg) photoPreviewImg.src = previewObjectUrl;
		if (photoFileMeta) photoFileMeta.textContent = `${file.name} (${_formatBytes(file.size)})`;
		photoPlaceholder?.classList.add('hidden');
		photoPreviewWrap?.classList.remove('hidden');
		_updatePreviewCard();
	};

	// Photo picker & drag-drop events
	dropzone?.addEventListener('click', (e) => {
		if ((e.target as HTMLElement)?.closest('#photo-clear-btn')) return;
		fileInput?.click();
	});
	dropzone?.addEventListener('dragover', (e) => {
		e.preventDefault();
		dropzone.classList.add('border-emerald-500', 'bg-emerald-50');
	});
	dropzone?.addEventListener('dragleave', () => {
		dropzone.classList.remove('border-emerald-500', 'bg-emerald-50');
	});
	dropzone?.addEventListener('drop', (e) => {
		e.preventDefault();
		dropzone.classList.remove('border-emerald-500', 'bg-emerald-50');
		const file = e.dataTransfer?.files?.[0] || null;
		if (file) _setPhotoFile(file);
	});
	fileInput?.addEventListener('change', () => {
		const file = fileInput.files?.[0] || null;
		if (file) _setPhotoFile(file);
	});
	photoClearBtn?.addEventListener('click', (e) => {
		e.stopPropagation();
		_setPhotoFile(null);
	});

	// Live preview updates on Step 3 inputs
	form.addEventListener('input', () => {
		if (currentStep === 3) _updatePreviewCard();
	});

	// Step navigation
	prevBtn?.addEventListener('click', () => {
		if (currentStep > 1) _renderStep(currentStep - 1);
	});
	nextBtn?.addEventListener('click', () => {
		if (!_validateStep(currentStep)) return;
		if (currentStep < 3) _renderStep(currentStep + 1);
	});
	triggers.forEach((btn) => {
		btn.addEventListener('click', () => {
			const target = Number(btn.dataset.stepTrigger);
			if (target === currentStep) return;
			if (target > currentStep && !_validateStep(currentStep)) return;
			_renderStep(target);
		});
	});

	// Submit handler
	form.addEventListener('submit', async (e) => {
		e.preventDefault();
		if (!_validateStep(1)) {
			_renderStep(1);
			return;
		}
		if (!_validateStep(3)) return;

		if (!apiUrl) {
			_showGlobalError('Chưa cấu hình PUBLIC_COMMUNITY_API_URL. Vui lòng deploy Cloudflare Worker và gắn URL trước khi gửi.');
			return;
		}
		if (!selectedFile) {
			_renderStep(1);
			_setFieldError('photo', 'Vui lòng chọn ảnh loài.');
			return;
		}

		_clearGlobalError();
		if (submitBtn) submitBtn.disabled = true;
		if (submitLabel) submitLabel.textContent = 'Đang tải ảnh lên R2 & tạo PR...';

		try {
			const optimizedFile = await _compressImage(selectedFile);
			const payload = _readFormPayload();
			const body = new FormData();
			body.append('photo', optimizedFile, optimizedFile.name);
			body.append('payload', JSON.stringify(payload));

			const res = await fetch(apiUrl, { method: 'POST', body });
			const json = await res.json().catch(() => ({}));

			if (!res.ok || !json.ok) {
				const hint = res.status === 404
					? 'Endpoint /api/community/submit chỉ chạy khi khởi động bằng `bun run prod` (server.mjs).'
					: `Gửi thất bại (mã ${res.status}). Vui lòng thử lại.`;
				throw new Error(json.error || hint);
			}

			form.classList.add('hidden');
			if (successImg) successImg.src = json.imageUrl || previewObjectUrl || '';
			if (successPrLink) {
				successPrLink.href = json.prUrl || 'https://github.com/qynntrn/ginger-wiki/pulls';
			}
			successPanel?.classList.remove('hidden');
		} catch (err) {
			_showGlobalError(err instanceof Error ? err.message : 'Có lỗi xảy ra khi gửi đóng góp.');
		} finally {
			if (submitBtn) submitBtn.disabled = false;
			if (submitLabel) submitLabel.textContent = 'Gửi đóng góp';
		}
	});

	successResetBtn?.addEventListener('click', () => {
		form.reset();
		_setPhotoFile(null);
		_clearAllFieldErrors();
		_clearGlobalError();
		successPanel?.classList.add('hidden');
		form.classList.remove('hidden');
		_renderStep(1);
	});

	_renderStep(1);
}
