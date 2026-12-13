/**
 * Server-side handler for POST /api/community/submit (used by server.mjs).
 * Uploads species photo to Cloudflare R2 via AWS SigV4 using .env keys,
 * then opens a GitHub Pull Request with content/species/<slug>.mdx.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
	ALLOWED_IMAGE_TYPES,
	MAX_IMAGE_BYTES,
	validateSubmission,
	buildSpeciesMdx,
	buildPrBody,
} from './community-submission.mjs';

const MAX_BODY_BYTES = 7 * 1024 * 1024;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

const EXT_BY_MIME = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
};

const _rateBuckets = new Map();

/** Minimal .env reader (does not override already-set environment variables). */
export function loadEnv(projectRoot) {
	const file = path.join(projectRoot, '.env');
	if (!fs.existsSync(file)) return;
	for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
		const m = /^\s*([A-Za-z_0-9]+)\s*=\s*(.*)\s*$/.exec(line);
		if (!m) continue;
		const value = m[2].trim().replace(/^["']|["']$/g, '');
		if (process.env[m[1]] === undefined) process.env[m[1]] = value;
	}
}

const _sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex');
const _hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

/** Sign an S3-compatible R2 PUT request using AWS SigV4. */
export function signR2Put(cfg, objectKey, body) {
	const now = new Date();
	const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
	const dateStamp = amzDate.slice(0, 8);
	const payloadHash = _sha256Hex(body);

	const canonicalUri = `/${cfg.bucket}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;
	const canonicalHeaders =
		`host:${new URL(cfg.endpoint).host}\n` +
		`x-amz-content-sha256:${payloadHash}\n` +
		`x-amz-date:${amzDate}\n`;
	const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
	const canonicalRequest = ['PUT', canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');

	const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
	const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, _sha256Hex(canonicalRequest)].join('\n');

	const kDate = _hmac(`AWS4${cfg.secretAccessKey}`, dateStamp);
	const kRegion = _hmac(kDate, cfg.region);
	const kService = _hmac(kRegion, 's3');
	const kSigning = _hmac(kService, 'aws4_request');
	const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

	return {
		url: `${cfg.endpoint}${canonicalUri}`,
		headers: {
			'Authorization':
				`AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, ` +
				`SignedHeaders=${signedHeaders}, Signature=${signature}`,
			'x-amz-content-sha256': payloadHash,
			'x-amz-date': amzDate,
		},
	};
}

async function _r2Put(cfg, objectKey, buffer, contentType) {
	const signed = signR2Put(cfg, objectKey, buffer);
	const res = await fetch(signed.url, {
		method: 'PUT',
		headers: {
			...signed.headers,
			'Content-Type': contentType,
			'Content-Length': String(buffer.length),
			'Cache-Control': 'public, max-age=31536000, immutable',
		},
		body: buffer,
	});
	if (!res.ok) {
		const detail = await res.text().catch(() => '');
		throw new Error(`R2 upload thất bại (${res.status}): ${detail.slice(0, 160)}`);
	}
}

async function _githubApi(token, apiPath, options = {}) {
	const res = await fetch(`https://api.github.com${apiPath}`, {
		...options,
		headers: {
			'Authorization': `Bearer ${token}`,
			'Accept': 'application/vnd.github+json',
			'User-Agent': 'GingerWiki-Server',
			'X-GitHub-Api-Version': '2022-11-28',
			...(options.body ? { 'Content-Type': 'application/json' } : {}),
			...(options.headers || {}),
		},
	});
	const data = await res.json().catch(() => null);
	return { ok: res.ok, status: res.status, data };
}

function _sendJson(res, status, body) {
	const raw = JSON.stringify(body);
	res.writeHead(status, {
		'Content-Type': 'application/json; charset=utf-8',
		'Content-Length': String(Buffer.byteLength(raw)),
	});
	res.end(raw);
}

function _checkRateLimit(ip) {
	const now = Date.now();
	const entry = _rateBuckets.get(ip);
	if (!entry || now > entry.resetAt) {
		_rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
		return true;
	}
	if (entry.count >= RATE_LIMIT_MAX) return false;
	entry.count += 1;
	return true;
}

async function _readBodyBuffer(req) {
	const chunks = [];
	let total = 0;
	for await (const chunk of req) {
		total += chunk.length;
		if (total > MAX_BODY_BYTES) {
			throw new Error('Dữ liệu gửi lên vượt quá giới hạn 7 MB.');
		}
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

function _readConfig() {
	const required = [
		'R2_ENDPOINT',
		'R2_BUCKET',
		'R2_ACCESS_KEY_ID',
		'R2_SECRET_ACCESS_KEY',
		'IMAGE_CDN_BASE_URL',
		'GITHUB_TOKEN',
	];
	const missing = required.filter((k) => !process.env[k]);
	if (missing.length) {
		return { ok: false, missing };
	}
	return {
		ok: true,
		r2: {
			endpoint: process.env.R2_ENDPOINT.replace(/\/$/, ''),
			region: process.env.R2_REGION || 'auto',
			bucket: process.env.R2_BUCKET,
			accessKeyId: process.env.R2_ACCESS_KEY_ID,
			secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
			publicBase: process.env.IMAGE_CDN_BASE_URL.replace(/\/$/, ''),
		},
		github: {
			token: process.env.GITHUB_TOKEN,
			repo: process.env.GITHUB_REPO || 'qynntrn/ginger-wiki',
			baseBranch: process.env.GITHUB_BASE_BRANCH || 'master',
		},
	};
}

export async function handleCommunitySubmit(req, res) {
	const cfg = _readConfig();
	if (!cfg.ok) {
		return _sendJson(res, 500, {
			ok: false,
			error: `Server thiếu biến môi trường trong .env: ${cfg.missing.join(', ')}`,
		});
	}

	const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
	if (!_checkRateLimit(ip)) {
		return _sendJson(res, 429, {
			ok: false,
			error: 'Bạn gửi quá nhiều lần trong thời gian ngắn. Vui lòng thử lại sau 10 phút.',
		});
	}

	let formData;
	try {
		const rawBody = await _readBodyBuffer(req);
		const contentType = req.headers['content-type'] || '';
		const webReq = new Request('http://localhost/api/community/submit', {
			method: 'POST',
			headers: { 'content-type': contentType },
			body: rawBody,
		});
		formData = await webReq.formData();
	} catch (err) {
		return _sendJson(res, 400, {
			ok: false,
			error: err instanceof Error ? err.message : 'Không thể đọc dữ liệu form.',
		});
	}

	let parsedPayload;
	try {
		parsedPayload = JSON.parse(String(formData.get('payload') || '{}'));
	} catch {
		return _sendJson(res, 400, { ok: false, error: 'Payload JSON không hợp lệ.' });
	}

	// Silent success for bot honeypot
	if (parsedPayload.website && String(parsedPayload.website).trim() !== '') {
		return _sendJson(res, 200, { ok: true, slug: 'submitted' });
	}

	const { ok, errors, data } = validateSubmission(parsedPayload);
	if (!ok) {
		const firstError = Object.values(errors)[0] || 'Thông tin loài chưa hợp lệ.';
		return _sendJson(res, 400, { ok: false, error: firstError, errors });
	}

	const photo = formData.get('photo');
	if (!photo || typeof photo === 'string' || photo.size === 0) {
		return _sendJson(res, 400, { ok: false, error: 'Vui lòng đính kèm ảnh loài.' });
	}
	if (!ALLOWED_IMAGE_TYPES.includes(photo.type)) {
		return _sendJson(res, 400, { ok: false, error: 'Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.' });
	}
	if (photo.size > MAX_IMAGE_BYTES) {
		return _sendJson(res, 400, { ok: false, error: 'Dung lượng ảnh tối đa là 5 MB.' });
	}

	const { token, repo, baseBranch } = cfg.github;
	const filePath = `content/species/${data.slug}.mdx`;

	try {
		// 1. Check duplicate slug on base branch before uploading to R2
		const existing = await _githubApi(token, `/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(baseBranch)}`);
		if (existing.ok) {
			return _sendJson(res, 409, {
				ok: false,
				error: `Loài "${data.name}" (${data.slug}) đã tồn tại trong cơ sở dữ liệu GingerWiki.`,
			});
		}

		// 2. Upload photo to Cloudflare R2 via SigV4
		const timestamp = Date.now();
		const ext = EXT_BY_MIME[photo.type] || 'jpg';
		const objectKey = `community/${data.slug}-${timestamp}.${ext}`;
		const photoBuffer = Buffer.from(await photo.arrayBuffer());
		await _r2Put(cfg.r2, objectKey, photoBuffer, photo.type);
		const imageUrl = `${cfg.r2.publicBase}/${objectKey}`;

		// 3. Get latest SHA of base branch
		const refRes = await _githubApi(token, `/repos/${repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`);
		if (!refRes.ok || !refRes.data?.object?.sha) {
			return _sendJson(res, 502, { ok: false, error: 'Không thể kết nối nhánh chính trên GitHub. Kiểm tra lại GITHUB_TOKEN.' });
		}
		const baseSha = refRes.data.object.sha;

		// 4. Create new branch
		const branchName = `community/${data.slug}-${timestamp}`;
		const createBranch = await _githubApi(token, `/repos/${repo}/git/refs`, {
			method: 'POST',
			body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: baseSha }),
		});
		if (!createBranch.ok) {
			return _sendJson(res, 502, { ok: false, error: 'Không thể tạo nhánh đề xuất trên GitHub.' });
		}

		// 5. Commit generated species MDX
		const mdxContent = buildSpeciesMdx(data, imageUrl);
		const commitRes = await _githubApi(token, `/repos/${repo}/contents/${filePath}`, {
			method: 'PUT',
			body: JSON.stringify({
				message: `feat(species): đề xuất bổ sung ${data.commonNameVi} (${data.name})`,
				content: Buffer.from(mdxContent, 'utf8').toString('base64'),
				branch: branchName,
			}),
		});
		if (!commitRes.ok) {
			return _sendJson(res, 502, { ok: false, error: 'Không thể tạo file loài mới trên GitHub.' });
		}

		// 6. Open Pull Request into master
		const prRes = await _githubApi(token, `/repos/${repo}/pulls`, {
			method: 'POST',
			body: JSON.stringify({
				title: `feat(species): bổ sung ${data.commonNameVi} (${data.name})`,
				head: branchName,
				base: baseBranch,
				body: buildPrBody(data, imageUrl, data.slug),
			}),
		});
		if (!prRes.ok || !prRes.data?.html_url) {
			return _sendJson(res, 502, { ok: false, error: 'Đã lưu file nhưng không thể mở Pull Request trên GitHub.' });
		}

		return _sendJson(res, 201, {
			ok: true,
			slug: data.slug,
			imageUrl,
			prUrl: prRes.data.html_url,
			prNumber: prRes.data.number,
		});
	} catch (err) {
		return _sendJson(res, 502, {
			ok: false,
			error: err instanceof Error ? err.message : 'Lỗi kết nối R2 hoặc GitHub.',
		});
	}
}
