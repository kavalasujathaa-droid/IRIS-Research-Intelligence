import React, { useEffect, useState, useRef, lazy, Suspense } from 'react';
import {
    KeyRound, LogOut, X, Menu, ArrowRight, LoaderCircle
} from 'lucide-react';

import { api, setApiToken, clearApiToken } from './api.js';

import Overview from './Overview.jsx';
import Library from './Library.jsx';
import Research from './Research.jsx';
import History from './History.jsx';
import Settings from './Settings.jsx';

const Graph = lazy(() => import('./Graph.jsx'));

const pages = [
    ['overview', 'Overview'],
    ['library', 'Library'],
    ['graph', 'Graph'],
    ['research', 'Research'],
    ['history', 'History'],
    ['settings', 'Settings']
];

function currentPage() {
    const page = location.hash.slice(1).split('?')[0];

    return pages.some(([id]) => id === page)
        ? page
        : 'overview';
}

export default function App() {
    const [page, setPage] = useState(currentPage);
    const [connected, setConnected] = useState(false);
    const [modal, setModal] = useState(true);
    const [mobile, setMobile] = useState(false);
    const [apiKey, setApiKey] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [requestedDocument, setRequestedDocument] = useState(null);
    const [messages, setMessages] = useState([]);
    const [asking, setAsking] = useState(false);

    const dialog = useRef(null);
    const session = useRef(0);

    useEffect(() => {
        const change = () => {
            setPage(currentPage());
            setMobile(false);
        };

        window.addEventListener('hashchange', change);

        return () => {
            window.removeEventListener('hashchange', change);
        };
    }, []);

    useEffect(() => {
        if (modal && !dialog.current?.open) {
            dialog.current?.showModal();
        } else if (!modal && dialog.current?.open) {
            dialog.current.close();
        }
    }, [modal]);

    useEffect(() => {
        const expired = () => {
            resetSession();
            setError('Your session has expired. Connect again.');
        };

        window.addEventListener('iris-session-expired', expired);

        return () => {
            window.removeEventListener('iris-session-expired', expired);
        };
    }, []);

    function navigate(id, documentId = null) {
        if (id === 'library') {
            setRequestedDocument(documentId);
        }

        location.hash = id;
        setPage(id);
        setMobile(false);
    }

    function openConnect() {
        setError('');
        setApiKey('');
        setModal(true);
    }

    function closeConnect() {
        if (busy) return;

        setModal(false);
        setApiKey('');
        setError('');
    }

    function resetSession() {
        session.current++;

        clearApiToken();

        setConnected(false);
        setMessages([]);
        setAsking(false);
        setRequestedDocument(null);
        setApiKey('');
        setError('');
        setModal(true);

        navigate('overview');
    }

    async function connect(event) {
        event.preventDefault();

        const key = apiKey.trim();

        if (!key || busy) return;

        setBusy(true);
        setError('');

        clearApiToken();

        try {
            const result = await api.connectGemini(key);

            if (!result.connected || !result.token) {
                throw new Error(
                    result.key_valid
                        ? 'Workspace is not ready. Please try again later.'
                        : 'Unable to validate your Gemini API key.'
                );
            }

            session.current++;

            setApiToken(result.token);
            setConnected(true);
            setModal(false);

        } catch (error) {
            clearApiToken();
            setConnected(false);
            setError(error.message);

        } finally {
            setApiKey('');
            setBusy(false);
        }
    }

    async function disconnect() {
        if (busy) return;

        setBusy(true);

        try {
            const request = api.disconnect();

            resetSession();

            await request;

        } catch {
            resetSession();

            setError(
                'Disconnected locally. Server session revocation could not be confirmed.'
            );

        } finally {
            setBusy(false);
        }
    }

    async function ask(question) {
        if (!connected || asking) return;

        const current = session.current;

        setAsking(true);

        try {
            const result = await api.ask(question);

            if (current === session.current) {
                setMessages(previous => [...previous, result]);
                return result;
            }

        } finally {
            if (current === session.current) {
                setAsking(false);
            }
        }
    }

    const props = {
        connected,
        onConnect: openConnect,
        onNavigate: navigate
    };

    let content;

    switch (page) {
        case 'library':
            content = (
                <Library
                    {...props}
                    requestedDocument={requestedDocument}
                />
            );
            break;

        case 'graph':
            content = (
                <Suspense fallback={
                    <div className="loading">
                        <LoaderCircle className="spin" />
                        Loading 3D workspace…
                    </div>
                }>
                    <Graph {...props} />
                </Suspense>
            );
            break;

        case 'research':
            content = (
                <Research
                    {...props}
                    messages={messages}
                    asking={asking}
                    onAsk={ask}
                    onClear={() => setMessages([])}
                />
            );
            break;

        case 'history':
            content = <History {...props} />;
            break;

        case 'settings':
            content = (
                <Settings
                    {...props}
                    onDisconnect={disconnect}
                />
            );
            break;

        default:
            content = <Overview {...props} />;
    }

    return (
        <div className="shell">

            <header className="topbar">

                <a
                    className="brand"
                    href="#overview"
                    onClick={() => navigate('overview')}
                    aria-label="IRIS home"
                >
                    <img src="/eagle.png" alt="" />
                    <span>IRIS</span>
                </a>

                <nav
                    className={mobile ? 'nav open' : 'nav'}
                    aria-label="Main navigation"
                >
                    {pages.map(([id, label]) => (
                        <button
                            key={id}
                            className={
                                page === id
                                    ? 'nav-link active'
                                    : 'nav-link'
                            }
                            aria-current={page === id ? 'page' : undefined}
                            onClick={() => navigate(id)}
                        >
                            {label}
                        </button>
                    ))}
                </nav>

                <div className="top-actions">

                    {connected ? (
                        <button
                            className="btn quiet compact"
                            onClick={disconnect}
                            disabled={busy}
                        >
                            <span className="status-dot" />

                            <span className="connection-label">
                                Connected
                            </span>

                            <LogOut size={15} />
                        </button>
                    ) : (
                        <button
                            className="btn gold compact"
                            onClick={openConnect}
                            disabled={busy}
                        >
                            <KeyRound size={15} />
                            Connect
                        </button>
                    )}

                    <button
                        className="icon-button mobile-menu"
                        aria-expanded={mobile}
                        aria-label="Toggle navigation"
                        onClick={() => setMobile(value => !value)}
                    >
                        {mobile ? <X /> : <Menu />}
                    </button>

                </div>

            </header>

            <main
                className={'page page-' + page}
                key={`${page}-${session.current}`}
            >
                {content}
            </main>

            <dialog
                ref={dialog}
                className="access-dialog"
                onCancel={event => {
                    event.preventDefault();
                    closeConnect();
                }}
                onClose={() => setModal(false)}
            >

                <form onSubmit={connect}>

                    <div className="dialog-heading">

                        <h2>Connect to IRIS</h2>

                        <button
                            type="button"
                            className="icon-button"
                            onClick={closeConnect}
                            disabled={busy}
                            aria-label="Close"
                        >
                            <X />
                        </button>

                    </div>

                    <p className="muted">
                        Connect your Gemini API key to start your
                        private research workspace.
                    </p>

                    <label htmlFor="gemini-key">
                        Gemini API key
                    </label>

                    <input
                        id="gemini-key"
                        name="gemini-key"
                        type="password"
                        value={apiKey}
                        autoComplete="off"
                        spellCheck={false}
                        required
                        placeholder="Enter your Gemini API key"
                        disabled={busy}
                        onChange={event => setApiKey(event.target.value)}
                    />

                    {error && (
                        <p role="alert" className="error">
                            {error}
                        </p>
                    )}

                    <button
                        className="btn gold full"
                        type="submit"
                        disabled={busy || !apiKey.trim()}
                    >
                        {busy ? 'Connecting…' : 'Connect Gemini'}

                        {busy
                            ? <LoaderCircle size={17} className="spin" />
                            : <ArrowRight size={17} />
                        }
                    </button>

                    <p className="small muted">
                        Don't have an API key?{' '}
                        <a
                            href="https://aistudio.google.com/apikey"
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: 'inherit', textDecoration: 'underline' }}
                        >
                            Create Gemini API key
                        </a>
                    </p>

                    <p className="small muted">
                        Your key is retained temporarily in the backend
                        session. Document excerpts are sent to Gemini
                        for AI processing.
                    </p>

                </form>

            </dialog>

        </div>
    );
}