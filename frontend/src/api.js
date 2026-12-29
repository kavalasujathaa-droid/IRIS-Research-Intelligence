let accessToken = '';

export function setApiToken(token) {
    accessToken = String(token || '').trim();
}

export function clearApiToken() {
    accessToken = '';
}

export class ApiError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

async function request(path, options = {}, authenticated = true) {
    const headers = new Headers(options.headers);
    const token = authenticated ? accessToken : '';

    if (token) {
        headers.set('Authorization', 'Bearer ' + token);
    }

    if (options.body && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
    }

    let response;

    try {
        response = await fetch('/api' + path, {
            ...options,
            headers,
            cache: 'no-store',
            redirect: 'error',
            credentials: 'omit'
        });
    } catch {
        throw new ApiError('Cannot reach the IRIS backend.');
    }

    const body = await response.json().catch(() => null);

    if (!response.ok) {
        if (
            response.status === 401 &&
            token &&
            token === accessToken &&
            path !== '/session'
        ) {
            clearApiToken();

            if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('iris-session-expired'));
            }
        }

        const known = {
            401: path === '/session'
                ? 'Invalid Gemini API key.'
                : 'Session expired. Please connect again.',
            403: 'Access denied.',
            404: 'Resource not found.',
            413: 'File or workspace limit exceeded.',
            429: 'Request or API quota limit reached.',
            503: 'Backend or AI provider unavailable.'
        };

        throw new ApiError(
            known[response.status] || 'Request failed.',
            response.status
        );
    }

    if (body === null && response.status !== 204) {
        throw new ApiError('Unexpected backend response.', response.status);
    }

    return body;
}

const enc = encodeURIComponent;
const json = JSON.stringify;

export const api = {
    connectGemini: apiKey => request('/session', {
        method: 'POST',
        body: json({ api_key: apiKey.trim() })
    }, false),

    session: () => request('/session'),

    disconnect: () => request('/session', {
        method: 'DELETE'
    }),

    health: () => request('/health'),

    graphHealth: () => request('/graph/health'),

    documents: () => request('/documents'),

    getDocument: id => request('/documents/' + enc(id)),

    uploadDocument: file => {
        const body = new FormData();
        body.append('file', file);

        return request('/documents', {
            method: 'POST',
            body
        });
    },

    deleteDocument: id => request('/documents/' + enc(id), {
        method: 'DELETE'
    }),

    indexDocument: id => request('/documents/' + enc(id) + '/index', {
        method: 'POST'
    }),

    graph: (search = '') =>
        request('/graph?' + new URLSearchParams({ search })),

    buildGraph: (id, offset = 0) =>
        request(
            '/graph/documents/' + enc(id) + '/build?' +
            new URLSearchParams({ offset: String(offset) }),
            { method: 'POST' }
        ),

    updateEntity: (id, label, type) =>
        request('/graph/entities', {
            method: 'PATCH',
            body: json({ id, label, type })
        }),

    updateRelationship: (source, target, kind, label) =>
        request('/graph/relationships', {
            method: 'PATCH',
            body: json({ source, target, kind, label })
        }),

    ask: question => request('/chat', {
        method: 'POST',
        body: json({ question })
    }),

    history: () => request('/chat/history')
};

export function asList(value) {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.value)) return value.value;

    throw new ApiError('Unexpected list response.');
}

export function formatSize(n) {
    if (!Number.isFinite(n)) return '—';

    return n < 1024
        ? n + ' B'
        : n < 1048576
            ? (n / 1024).toFixed(1) + ' KB'
            : (n / 1048576).toFixed(1) + ' MB';
}

export function graphProgress(result, previous = 0) {
    if (!result?.has_more) {
        return { complete: true, next: 0 };
    }

    const next = Number(result.next_offset);

    if (!Number.isInteger(next) || next <= previous) {
        throw new ApiError('Graph progress did not advance.');
    }

    return { complete: false, next };
}