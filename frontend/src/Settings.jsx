import React, { useEffect, useState } from 'react';
import {
  Box, KeyRound, Database, RefreshCw, LogOut
} from 'lucide-react';

import { api } from './api.js';
import { Heading, Loading } from './shared.jsx';

export default function Settings({
  connected,
  onConnect,
  onDisconnect
}) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;

    setStatus(null);

    if (!connected) {
      setLoading(false);
      return;
    }

    setLoading(true);

    Promise.allSettled([
      api.health(),
      api.graphHealth()
    ]).then(([health, graph]) => {
      if (!active) return;

      setStatus({
        health: health.status === 'fulfilled'
          ? health.value : null,

        graph: graph.status === 'fulfilled'
          ? graph.value : null
      });

      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [connected, revision]);

  const rows = [
    [
      'FastAPI',
      status?.health?.backend === 'healthy',
      'Backend API'
    ],
    [
      'SQLite',
      status?.health?.database === 'connected',
      'Document and vector storage'
    ],
    [
      'Neo4j',
      status?.graph?.neo4j === 'connected',
      'Knowledge graph database'
    ]
  ];

  function scrollTo(event, id) {
    event.preventDefault();

    document.getElementById(id)?.scrollIntoView({
      block: 'start',
      behavior: 'smooth'
    });
  }

  return (
    <section>
      <Heading
        title="Settings"
        description="Manage your AI connection and workspace."
      />

      <div className="settings-layout">

        <nav
          className="settings-nav"
          aria-label="Settings sections"
        >
          <a
            href="#model"
            onClick={event => scrollTo(event, 'model')}
          >
            <Box size={18} />
            AI model
          </a>

          <a
            href="#access"
            onClick={event => scrollTo(event, 'access')}
          >
            <KeyRound size={18} />
            API access
          </a>

          <a
            href="#connections"
            onClick={event => scrollTo(event, 'connections')}
          >
            <Database size={18} />
            Data connections
          </a>
        </nav>

        <div className="settings-content">

          <section id="model" className="settings-section">
            <h2>
              <Box size={22} />
              AI model
            </h2>

            <label>AI provider</label>

            <div className="readonly-field">
              Google Gemini
            </div>

            <p className="small muted">
              The Gemini model is managed by the backend.
              Your own API key is used for AI requests.
            </p>
          </section>

          <section id="access" className="settings-section">
            <h2>
              <KeyRound size={22} />
              API access
            </h2>

            <label>Gemini API connection</label>

            <div className="readonly-field">
              {connected ? 'Connected' : 'Not connected'}
            </div>

            <p className="small muted">
              Your API key is retained temporarily in the
              backend session. The browser holds only a
              temporary workspace access token.
            </p>

            {connected ? (
              <button
                className="btn outline"
                onClick={onDisconnect}
              >
                <LogOut size={16} />
                Disconnect
              </button>
            ) : (
              <button
                className="btn gold"
                onClick={onConnect}
              >
                <KeyRound size={16} />
                Connect Gemini
              </button>
            )}

            <p className="small muted">
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'inherit' }}
              >
                Create or manage Gemini API keys
              </a>
            </p>
          </section>

          <section
            id="connections"
            className="settings-section"
          >
            <div className="section-row">
              <h2>
                <Database size={22} />
                Data connections
              </h2>

              <button
                className="icon-button"
                title="Refresh status"
                aria-label="Refresh status"
                disabled={!connected || loading}
                onClick={() => setRevision(value => value + 1)}
              >
                <RefreshCw size={18} />
              </button>
            </div>

            {loading && (
              <Loading text="Checking services…" />
            )}

            {rows.map(([name, healthy, description]) => (
              <div className="service-row" key={name}>

                <span
                  className={
                    'status-dot ' +
                    (
                      connected && status
                        ? healthy ? '' : 'offline'
                        : 'unknown'
                    )
                  }
                />

                <div>
                  <strong>{name}</strong>

                  <p className="small muted">
                    {description}
                  </p>
                </div>

                <span className={healthy ? 'supported' : 'muted'}>
                  {!connected
                    ? 'Not connected'
                    : loading
                      ? 'Checking'
                      : healthy
                        ? 'Connected'
                        : status
                          ? 'Unavailable'
                          : 'Unknown'}
                </span>

              </div>
            ))}

            {status?.health?.version && (
              <p className="small muted">
                Backend version: {status.health.version}
              </p>
            )}

          </section>

        </div>

      </div>
    </section>
  );
}