import { isAuthenticated, sanitizeNextPath, saveAuth, verifyCredentials } from '../lib/auth.mjs';
import { BASE } from '../lib/base.mjs';

const params = new URLSearchParams(window.location.search);
const nextPath = sanitizeNextPath(params.get('next'), BASE);

if (isAuthenticated()) {
	window.location.replace(nextPath);
}

const form = document.getElementById('login-form') as HTMLFormElement | null;
const userInput = document.getElementById('login-username') as HTMLInputElement | null;
const passInput = document.getElementById('login-password') as HTMLInputElement | null;
const rememberInput = document.getElementById('login-remember') as HTMLInputElement | null;
const errorBox = document.getElementById('login-error') as HTMLElement | null;
const toggleBtn = document.getElementById('toggle-password') as HTMLButtonElement | null;
const iconShow = toggleBtn?.querySelector('.icon-show');
const iconHide = toggleBtn?.querySelector('.icon-hide');

const _setError = (msg: string) => {
	if (!errorBox) return;
	if (!msg) {
		errorBox.textContent = '';
		errorBox.classList.add('hidden');
		return;
	}
	errorBox.textContent = msg;
	errorBox.classList.remove('hidden');
};

toggleBtn?.addEventListener('click', () => {
	if (!passInput) return;
	const hidden = passInput.type === 'password';
	passInput.type = hidden ? 'text' : 'password';
	toggleBtn.setAttribute('aria-label', hidden ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
	toggleBtn.setAttribute('aria-pressed', String(hidden));
	iconShow?.classList.toggle('hidden', hidden);
	iconHide?.classList.toggle('hidden', !hidden);
});

userInput?.addEventListener('input', () => _setError(''));
passInput?.addEventListener('input', () => _setError(''));

form?.addEventListener('submit', (e) => {
	e.preventDefault();
	const username = userInput?.value ?? '';
	const password = passInput?.value ?? '';
	if (!verifyCredentials(username, password)) {
		_setError('Tên đăng nhập hoặc mật khẩu không đúng.');
		passInput?.focus();
		passInput?.select();
		return;
	}
	saveAuth(rememberInput?.checked ?? true);
	window.location.replace(nextPath);
});
