import React, {
  useEffect, useMemo, useRef, useState
} from 'react';

import {
  Search, ZoomIn, ZoomOut, Maximize,
  Network, Pencil, ArrowUpRight
} from 'lucide-react';

import { api } from './api.js';
import {
  Heading, AccessGate, Loading,
  ErrorNotice, Notice
} from './shared.jsx';

import Scene3D from './Scene3D.jsx';

const readable = value =>
  String(value || 'Related to').replace(/_/g, ' ');

export default function Graph({
  connected, onConnect, onNavigate
}) {
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('focus');
  const [selected, setSelected] = useState(null);
  const [edgeId, setEdgeId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [label, setLabel] = useState('');
  const [type, setType] = useState('');
  const [revision, setRevision] = useState(0);

  const controls = useRef(null);

  useEffect(() => {
    let active = true;

    setData(null);
    setEdgeId(null);
    setError('');

    if (!connected) {
      setLoading(false);
      setSelected(null);
      return;
    }

    setLoading(true);

    api.graph(query)
      .then(result => {
        if (!active) return;

        if (
          !Array.isArray(result.nodes) ||
          !Array.isArray(result.edges)
        ) {
          throw new Error('Invalid graph response.');
        }

        setData(result);

        setSelected(previous => {
          const matching = query && result.nodes.find(
            n => String(n.label || n.id)
              .toLowerCase()
              .includes(query.toLowerCase())
          );

          return matching?.id ??
            (result.nodes.some(n => n.id === previous)
              ? previous
              : result.nodes[0]?.id ?? null);
        });
      })
      .catch(error => {
        if (active) setError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [connected, query, revision]);

  const node = data?.nodes.find(n => n.id === selected);
  const edge = data?.edges.find(e => e.id === edgeId);

  const names = useMemo(() => new Map(
    (data?.nodes || []).map(n => [n.id, n.label || n.id])
  ), [data]);

  const connections = useMemo(() =>
    (data?.edges || []).filter(
      e => e.source === selected || e.target === selected
    ),
    [data, selected]
  );

  const visibleData = useMemo(() => {
    if (!data || mode === 'all' || !selected) return data;

    const ids = new Set([selected]);

    connections.forEach(connection => {
      ids.add(connection.source);
      ids.add(connection.target);
    });

    return {
      nodes: data.nodes.filter(n => ids.has(n.id)),
      edges: connections,
      focusId: selected
    };
  }, [data, mode, selected, connections]);

  useEffect(() => {
    setLabel(edge ? edge.label || edge.kind : node?.label || '');
    setType(edge ? '' : node?.type || '');
  }, [node, edge]);

  function choose(id) {
    setSelected(id);
    setEdgeId(null);
    setNotice('');
  }

  function runSearch(event) {
    event.preventDefault();

    setNotice('');

    if (search.trim() === query) {
      setRevision(value => value + 1);
    } else {
      setQuery(search.trim());
    }
  }

  async function save(event) {
    event.preventDefault();

    if (
      busy ||
      !node ||
      !label.trim() ||
      (!edge && !type.trim())
    ) return;

    setBusy(true);
    setError('');
    setNotice('');

    try {
      if (edge) {
        await api.updateRelationship(
          edge.source,
          edge.target,
          edge.kind || edge.label,
          label.trim()
        );
      } else {
        await api.updateEntity(
          node.id,
          label.trim(),
          type.trim()
        );
      }

      setNotice('Graph display updated.');
      setRevision(value => value + 1);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <Heading
        title="Graph"
        description="Explore how your information is connected."
      >
        {connected && (
          <form className="graph-search" onSubmit={runSearch}>
            <div className="search-field">
              <Search size={17} />
              <input
                aria-label="Search entities"
                placeholder="Search student, subject or concept…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            <button
              className="btn outline"
              disabled={loading || busy}
            >
              Search
            </button>
          </form>
        )}
      </Heading>

      {!connected ? (
        <AccessGate onConnect={onConnect} />
      ) : (
        <>
          <ErrorNotice message={error} />
          <Notice message={notice} />

          {loading ? (
            <Loading text="Loading knowledge graph…" />
          ) : data?.nodes.length ? (
            <>
              <div className="graph-view-switch">
                <button
                  className={'btn outline ' + (mode === 'focus' ? 'view-active' : '')}
                  aria-pressed={mode === 'focus'}
                  onClick={() => setMode('focus')}
                >
                  Focused graph
                </button>

                <button
                  className={'btn outline ' + (mode === 'all' ? 'view-active' : '')}
                  aria-pressed={mode === 'all'}
                  onClick={() => setMode('all')}
                >
                  Full graph
                </button>

                <span className="small muted">
                  {data.nodes.length} entities · {data.edges.length} relationships
                </span>
              </div>

              <div className="graph-layout">
                <div className="graph-viewport">

                  <div className="graph-meta">
                    {visibleData.nodes.length} visible entities
                    {' · '}
                    {visibleData.edges.length} relationships
                  </div>

                  <Scene3D
                    data={visibleData}
                    selectedId={selected}
                    selectedEdgeId={edgeId}
                    onSelect={choose}
                    controlsRef={controls}
                  />

                  <div className="graph-controls">
                    <button
                      className="icon-button"
                      aria-label="Zoom in"
                      onClick={() => controls.current?.zoomIn()}
                    >
                      <ZoomIn size={19} />
                    </button>

                    <button
                      className="icon-button"
                      aria-label="Zoom out"
                      onClick={() => controls.current?.zoomOut()}
                    >
                      <ZoomOut size={19} />
                    </button>

                    <button
                      className="icon-button"
                      aria-label="Fit graph"
                      onClick={() => controls.current?.fit()}
                    >
                      <Maximize size={18} />
                    </button>
                  </div>

                  <p className="graph-help">
                    Drag to rotate · Scroll to zoom · Select an entity
                  </p>
                </div>

                <aside className="inspector">
                  <h3>Entity details</h3>

                  <label htmlFor="node-select">
                    Explore entity
                  </label>

                  <select
                    id="node-select"
                    value={selected ?? ''}
                    onChange={e => choose(e.target.value)}
                  >
                    {data.nodes.map(n => (
                      <option key={n.id} value={n.id}>
                        {n.label || n.id}
                      </option>
                    ))}
                  </select>

                  {node && (
                    <div className="inspector-section">
                      <h3 className="entity-name">{node.label}</h3>
                      <span className="entity-type">{node.type}</span>
                    </div>
                  )}

                  <div className="inspector-section">
                    <h4>
                      Connected information ({connections.length})
                    </h4>

                    <div className="connection-list">
                      {connections.map(connection => {
                        const incoming = connection.target === selected;
                        const other = incoming
                          ? connection.source
                          : connection.target;

                        return (
                          <div
                            className="connection-row"
                            key={connection.id}
                          >
                            <button
                              className={
                                'connection-info ' +
                                (edgeId === connection.id ? 'view-active' : '')
                              }
                              onClick={() => setEdgeId(
                                edgeId === connection.id
                                  ? null
                                  : connection.id
                              )}
                            >
                              <strong>{names.get(other) || other}</strong>

                              <small>
                                {incoming ? 'Incoming' : 'Outgoing'}
                                {' · '}
                                {readable(connection.label || connection.kind)}
                              </small>
                            </button>

                            <button
                              className="icon-button"
                              aria-label={'Explore ' + (names.get(other) || other)}
                              onClick={() => choose(other)}
                            >
                              <ArrowUpRight size={16} />
                            </button>
                          </div>
                        );
                      })}

                      {!connections.length && (
                        <p className="muted small">
                          No related entities found.
                        </p>
                      )}
                    </div>
                  </div>

                  {edge && (
                    <div className="inspector-section">
                      <h4>Selected relationship</h4>
                      <p>{names.get(edge.source) || edge.source}</p>
                      <p className="relation-name">
                        ↓ {readable(edge.label || edge.kind)}
                      </p>
                      <p>{names.get(edge.target) || edge.target}</p>
                    </div>
                  )}

                  <div className="inspector-section">
                    <h4>Evidence chunks</h4>

                    <p className="small muted">
                      {((edge || node)?.source_ids || [])
                        .map(id => '#' + id)
                        .join(', ') || 'No references available'}
                    </p>

                    <button
                      className="source-link"
                      onClick={() => onNavigate('library')}
                    >
                      Open document library <ArrowUpRight size={14} />
                    </button>
                  </div>

                  <details className="inspector-section">
                    <summary>
                      Edit display information
                    </summary>

                    <form className="edit-entity-form" onSubmit={save}>
                      <label htmlFor="entity-label">
                        Display label
                      </label>

                      <input
                        id="entity-label"
                        value={label}
                        onChange={e => setLabel(e.target.value)}
                        required
                      />

                      {!edge && (
                        <>
                          <label htmlFor="entity-type">Entity type</label>
                          <input
                            id="entity-type"
                            value={type}
                            onChange={e => setType(e.target.value)}
                            required
                          />
                        </>
                      )}

                      <button
                        className="btn gold full"
                        disabled={busy || !label.trim() || (!edge && !type.trim())}
                      >
                        <Pencil size={14} />
                        {busy ? 'Saving…' : 'Save changes'}
                      </button>
                    </form>
                  </details>
                </aside>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <Network size={42} />
              <h3>{data ? 'No matching entities' : 'Graph unavailable'}</h3>
              <p>
                {data
                  ? 'Build a graph from your documents or try another search.'
                  : 'Check your graph database connection.'}
              </p>
              <button
                className="btn outline"
                onClick={() => onNavigate('library')}
              >
                Open library
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}