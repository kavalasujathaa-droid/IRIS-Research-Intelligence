import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Network } from 'lucide-react';

const colors = [
  0x245b43,
  0x30586d,
  0xb89b64,
  0x427265
];

function colorFor(node) {
  let hash = 0;

  for (const char of String(node.type || node.id)) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }

  return colors[hash % colors.length];
}

function layout(nodes, edges, focusId) {
  const points = new Map();

  if (nodes.length === 1) {
    points.set(nodes[0].id, new THREE.Vector3());
    return points;
  }

  if (focusId && nodes.some(node => node.id === focusId)) {
    const others = nodes.filter(node => node.id !== focusId);
    const radius = Math.max(2.3, Math.sqrt(others.length) * 1.05);

    points.set(focusId, new THREE.Vector3());

    others.forEach((node, index) => {
      const angle = index * Math.PI * 2 / others.length;

      points.set(node.id, new THREE.Vector3(
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        index % 2 ? 0.15 : -0.15
      ));
    });

    return points;
  }

  const radius = Math.max(2, Math.sqrt(nodes.length) * 0.85);

  nodes.forEach((node, index) => {
    const y = 1 - 2 * (index + 0.5) / nodes.length;
    const r = Math.sqrt(1 - y * y);
    const angle = index * 2.399963;

    points.set(node.id, new THREE.Vector3(
      Math.cos(angle) * r * radius,
      y * radius,
      Math.sin(angle) * r * radius
    ));
  });

  const indices = new Map(nodes.map((node, index) => [node.id, index]));

  const uniqueEdges = new Map();

  for (const edge of edges) {
    uniqueEdges.set(
      JSON.stringify([edge.source, edge.target].sort()),
      edge
    );
  }

  for (let step = 0; step < 55; step++) {
    const forces = nodes.map(() => new THREE.Vector3());

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const d = points.get(nodes[i].id).clone()
          .sub(points.get(nodes[j].id));

        const distance = Math.max(d.lengthSq(), 0.1);

        d.normalize().multiplyScalar(0.36 / distance);

        forces[i].add(d);
        forces[j].sub(d);
      }
    }

    for (const edge of uniqueEdges.values()) {
      const a = indices.get(edge.source);
      const b = indices.get(edge.target);

      if (a === undefined || b === undefined || a === b) continue;

      const d = points.get(edge.target).clone()
        .sub(points.get(edge.source));

      d.normalize().multiplyScalar(
        (points.get(edge.target).distanceTo(points.get(edge.source)) - 2.2)
        * 0.018
      );

      forces[a].add(d);
      forces[b].sub(d);
    }

    nodes.forEach((node, index) => {
      points.get(node.id)
        .add(forces[index].clampLength(0, 0.16))
        .multiplyScalar(0.998);
    });
  }

  return points;
}

export default function Scene3D({
  hero = false,
  data,
  selectedId,
  selectedEdgeId,
  onSelect,
  controlsRef
}) {
  const host = useRef(null);
  const selected = useRef(selectedId);
  const selectedEdge = useRef(selectedEdgeId);
  const select = useRef(onSelect);

  const [failed, setFailed] = useState(false);

  selected.current = selectedId;
  selectedEdge.current = selectedEdgeId;
  select.current = onSelect;

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    setFailed(false);

    let renderer, envTarget, orbit, observer, frame;
    let disposed = false;
    let camera;
    let hovered = null;

    let clearContext = () => { };
    let clearPointer = () => { };

    const scene = new THREE.Scene();

    const labels = [];
    const meshes = [];
    const links = [];
    const geometries = new Set();
    const materials = new Set();
    const edgePositions = new Map();

    const nodes = data?.nodes || [];
    const edges = data?.edges || [];

    function cleanup() {
      disposed = true;

      cancelAnimationFrame(frame);

      observer?.disconnect();
      orbit?.dispose();

      clearContext();
      clearPointer();

      scene.traverse(object => {
        if (object.geometry) geometries.add(object.geometry);

        if (object.material) {
          for (const material of [].concat(object.material)) {
            materials.add(material);
          }
        }
      });

      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());

      envTarget?.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();

      labels.forEach(label => label.element.remove());

      if (controlsRef) controlsRef.current = null;
    }

    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      });

      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;

      el.append(renderer.domElement);
      renderer.domElement.setAttribute('aria-hidden', 'true');

      const onLost = event => {
        event.preventDefault();
        setFailed(true);
        cancelAnimationFrame(frame);
      };

      renderer.domElement.addEventListener('webglcontextlost', onLost);

      clearContext = () =>
        renderer.domElement.removeEventListener('webglcontextlost', onLost);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();

      envTarget = pmrem.fromScene(room, 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.60;

      room.dispose();
      pmrem.dispose();

      camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);

      const key = new THREE.DirectionalLight(0xffe8bb, 2.2);
      key.position.set(-4, 5, 5);

      scene.add(key, new THREE.AmbientLight(0xffffff, 0.36));

      const fill = new THREE.PointLight(0x8fb9a5, 6, 15);
      fill.position.set(4, 2, 2);
      scene.add(fill);

      const group = new THREE.Group();
      scene.add(group);

      const gold = new THREE.MeshStandardMaterial({
        color: 0xbda16a,
        metalness: 0.82,
        roughness: 0.28
      });

      const linkMat = new THREE.MeshStandardMaterial({
        color: 0xbca270,
        metalness: 0.56,
        roughness: 0.35
      });

      const dimMat = new THREE.MeshBasicMaterial({
        color: 0x7b9486,
        transparent: true,
        opacity: 0.17,
        depthWrite: false
      });

      const highlightMat = new THREE.MeshBasicMaterial({
        color: 0xe8ca8f
      });

      [gold, linkMat, dimMat, highlightMat].forEach(
        material => materials.add(material)
      );

      const sphereGeom = new THREE.SphereGeometry(1, 32, 20);
      geometries.add(sphereGeom);

      function sphere(position, radius, color, metalness = 0.36) {
        const material = color === 0xbda16a
          ? gold
          : new THREE.MeshPhysicalMaterial({
            color,
            metalness,
            roughness: 0.28,
            clearcoat: 0.35
          });

        const mesh = new THREE.Mesh(sphereGeom, material);

        mesh.scale.setScalar(radius);
        mesh.position.copy(position);

        group.add(mesh);

        return mesh;
      }

      function link(a, b, radius = 0.02) {
        const d = b.clone().sub(a);

        if (d.length() < 0.0001) return null;

        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(radius, radius, d.length(), 8),
          linkMat
        );

        mesh.position.copy(a).add(b).multiplyScalar(0.5);

        mesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          d.normalize()
        );

        group.add(mesh);

        return mesh;
      }

      function label(text, position, kind, id = null, offset = 0) {
        const element = window.document.createElement('span');

        element.className = 'scene-label ' +
          (kind === 'node' ? 'node-label' : 'edge-label');

        element.textContent = text;

        el.append(element);

        labels.push({
          element,
          position: position.clone(),
          kind,
          id,
          offset
        });
      }

      let initialDistance = 7.8;
      let center = new THREE.Vector3(0, 0.35, 0);

      if (hero) {
        const a = new THREE.Vector3(-0.95, 0.42, 0.15);
        const b = new THREE.Vector3(0.7, 1.8, -0.18);
        const c = new THREE.Vector3(1.3, -0.28, 0.26);

        sphere(a, 0.8, 0x124b32, 0.42);
        sphere(b, 0.57, 0xbda16a);
        sphere(c, 0.58, 0x284f62, 0.5);

        link(a, b, 0.034);
        link(b, c, 0.034);
        link(a, c, 0.034);

        const stone = new THREE.MeshStandardMaterial({
          color: 0x12251b,
          roughness: 0.78,
          metalness: 0.12
        });

        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(1.75, 1.8, 0.27, 96),
          stone
        );

        base.position.y = -1.14;
        scene.add(base);

        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(1.745, 0.009, 8, 96),
          gold
        );

        rim.rotation.x = Math.PI / 2;
        rim.position.y = -1.002;
        scene.add(rim);

        camera.position.set(0, 1.45, 7.8);
        camera.lookAt(center);

      } else {
        const positions = layout(nodes, edges, data?.focusId);

        const size = nodes.length <= 2
          ? 0.65
          : nodes.length <= 18
            ? 0.34
            : 0.23;

        for (const node of nodes) {
          const position = positions.get(node.id);
          const mesh = sphere(position, size, colorFor(node));

          mesh.userData.node = node;
          mesh.userData.radius = size;

          meshes.push(mesh);

          label(
            node.label || node.id,
            position,
            'node',
            node.id,
            24
          );
        }

        const pairs = new Map();

        for (const edge of edges) {
          const a = positions.get(edge.source);
          const b = positions.get(edge.target);

          if (!a || !b) continue;

          const midpoint = a.clone().add(b).multiplyScalar(0.5);

          const text = String(edge.label || edge.kind || '')
            .replace(/_/g, ' ');

          edgePositions.set(edge.id, {
            position: midpoint,
            text
          });

          const pair = JSON.stringify(
            [edge.source, edge.target].sort()
          );

          if (!pairs.has(pair)) {
            const mesh = link(a, b, 0.012);

            if (mesh) {
              const entry = {
                mesh,
                source: edge.source,
                target: edge.target,
                ids: new Set()
              };

              pairs.set(pair, entry);
              links.push(entry);
            }
          }

          pairs.get(pair)?.ids.add(edge.id);

          if (edges.length <= 8 && edge.source !== edge.target) {
            label(text, midpoint, 'edge', edge.id);
          }
        }

        if (edges.length > 8) {
          label('', new THREE.Vector3(), 'selected-edge');
        }

        const maxRadius = Math.max(
          2,
          ...[...positions.values()].map(p => p.length() + size)
        );

        initialDistance = Math.max(7.8, maxRadius * 3.8);
        center = new THREE.Vector3();

        camera.position.set(
          0,
          maxRadius * 0.22,
          initialDistance
        );

        const grid = new THREE.GridHelper(
          Math.max(14, maxRadius * 5),
          36,
          0x37564a,
          0x233b32
        );

        grid.position.y = -maxRadius * 0.75 - 0.25;
        grid.material.transparent = true;
        grid.material.opacity = 0.25;

        scene.add(grid);

        orbit = new OrbitControls(camera, renderer.domElement);

        orbit.target.copy(center);
        orbit.enableDamping = true;
        orbit.dampingFactor = 0.08;
        orbit.minDistance = 0.8;
        orbit.maxDistance = initialDistance * 4;

        orbit.update();
        orbit.saveState();

        if (controlsRef) {
          controlsRef.current = {
            zoomIn() {
              camera.position.sub(orbit.target)
                .multiplyScalar(0.82)
                .add(orbit.target);

              orbit.update();
            },
            zoomOut() {
              camera.position.sub(orbit.target)
                .multiplyScalar(1.22)
                .add(orbit.target);

              orbit.update();
            },
            fit() {
              orbit.reset();
            }
          };
        }

        const pointer = new THREE.Vector2();
        const ray = new THREE.Raycaster();

        let start = null;

        function hit(event) {
          const rect = renderer.domElement.getBoundingClientRect();

          pointer.set(
            (event.clientX - rect.left) / rect.width * 2 - 1,
            -(event.clientY - rect.top) / rect.height * 2 + 1
          );

          ray.setFromCamera(pointer, camera);

          return ray.intersectObjects(meshes, false)[0]
            ?.object.userData.node.id ?? null;
        }

        const down = event => {
          start = [event.clientX, event.clientY];
        };

        const up = event => {
          if (
            !start ||
            Math.hypot(
              event.clientX - start[0],
              event.clientY - start[1]
            ) > 5
          ) {
            start = null;
            return;
          }

          start = null;

          const id = hit(event);

          if (id !== null) select.current?.(id);
        };

        const move = event => {
          hovered = hit(event);
        };

        const leave = () => {
          hovered = null;
        };

        const canvas = renderer.domElement;

        canvas.addEventListener('pointerdown', down);
        canvas.addEventListener('pointerup', up);
        canvas.addEventListener('pointermove', move);
        canvas.addEventListener('pointerleave', leave);

        clearPointer = () => {
          canvas.removeEventListener('pointerdown', down);
          canvas.removeEventListener('pointerup', up);
          canvas.removeEventListener('pointermove', move);
          canvas.removeEventListener('pointerleave', leave);
        };
      }

      const reduced = matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;

      function draw() {
        if (disposed) return;

        orbit?.update();

        for (const mesh of meshes) {
          const active = mesh.userData.node.id === selected.current;
          const over = mesh.userData.node.id === hovered;

          mesh.scale.setScalar(
            mesh.userData.radius * (active ? 1.28 : over ? 1.1 : 1)
          );

          mesh.material.emissive?.setHex(
            active ? 0x85642d : 0x000000
          );

          mesh.material.emissiveIntensity = active ? 0.45 : 0;
        }

        for (const entry of links) {
          const related =
            entry.source === selected.current ||
            entry.target === selected.current;

          entry.mesh.material = entry.ids.has(selectedEdge.current)
            ? highlightMat
            : related || edges.length <= 8
              ? linkMat
              : dimMat;
        }

        renderer.render(scene, camera);

        for (const item of labels) {
          let visible = true;

          if (item.kind === 'node') {
            visible =
              nodes.length <= 18 ||
              item.id === selected.current ||
              item.id === hovered;

            item.element.classList.toggle(
              'active-label',
              item.id === selected.current
            );
          }

          if (item.kind === 'selected-edge') {
            const relation = edgePositions.get(selectedEdge.current);

            visible = !!relation;

            if (relation) {
              item.position.copy(relation.position);
              item.element.textContent = relation.text;
            }
          }

          const v = item.position.clone().project(camera);

          const outside =
            v.z > 1 ||
            v.z < -1 ||
            Math.abs(v.x) > 1 ||
            Math.abs(v.y) > 1;

          item.element.style.display =
            visible && !outside ? '' : 'none';

          item.element.style.left =
            (v.x * 0.5 + 0.5) * el.clientWidth + 'px';

          item.element.style.top =
            (-v.y * 0.5 + 0.5) * el.clientHeight + item.offset + 'px';
        }
      }

      function resize() {
        if (!el.clientWidth || !el.clientHeight) return;

        camera.aspect = el.clientWidth / el.clientHeight;
        camera.updateProjectionMatrix();

        if (hero) {
          camera.position.z = 7.8 * Math.max(1, 1.05 / camera.aspect);
          camera.lookAt(center);
        }

        renderer.setSize(el.clientWidth, el.clientHeight);
        draw();
      }

      observer = new ResizeObserver(resize);
      observer.observe(el);

      resize();

      function tick(time) {
        if (hero && !reduced) {
          group.rotation.y = Math.sin(time * 0.00048) * 0.24;
        }

        draw();
        frame = requestAnimationFrame(tick);
      }

      if (!hero || !reduced) {
        frame = requestAnimationFrame(tick);
      }

    } catch {
      cleanup();
      setFailed(true);
      return;
    }

    return cleanup;

  }, [hero, data, controlsRef]);

  return (
    <div
      className={hero ? 'scene hero-scene' : 'scene graph-scene'}
      ref={host}
      aria-label={hero ? undefined : 'Interactive knowledge graph'}
      aria-hidden={hero || undefined}
    >
      {failed && (
        <div className="scene-fallback">
          <Network size={64} strokeWidth={1} />

          {!hero && (
            <p>
              3D rendering unavailable. Explore the entity list instead.
            </p>
          )}
        </div>
      )}
    </div>
  );
}