import * as THREE from 'https://unpkg.com/three@0.169.0/build/three.module.js';

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

const SPECS = {
  miner:   { cost: 5,  color: 0x2ea043, h: 1.0 },
  belt:    { cost: 1,  color: 0x58a6ff, h: 0.25 },
  smelter: { cost: 10, color: 0xd29922, h: 1.1 },
};

export function createTezForge(scene, onHud) {
  const state = {
    ore: 25,
    plate: 0,
    dir: 0,
    tool: 'miner',
  };

  const machines = new Map();
  let acc = 0;

  function makeMesh(type, dir, gx, gz) {
    const spec = SPECS[type];
    const group = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, spec.h, 0.9),
      new THREE.MeshStandardMaterial({ color: spec.color })
    );
    body.position.y = spec.h / 2;
    group.add(body);

    const arrow = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.12, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    arrow.position.set(0, spec.h + 0.06, 0.2);
    group.add(arrow);

    group.position.set(gx, 0, gz);
    group.rotation.y = (dir * Math.PI) / 2;
    scene.add(group);
    return group;
  }

  function save() {
    const items = [];
    for (const [key, m] of machines.entries()) {
      const [x, z] = key.split(',').map(Number);
      items.push({ x, z, type: m.type, dir: m.dir, queue: m.queue });
    }
    localStorage.setItem('tezforge_save_v1', JSON.stringify({ state, items }));
  }

  function load() {
    const raw = localStorage.getItem('tezforge_save_v1');
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      Object.assign(state, data.state || {});
      for (const it of data.items || []) {
        const mesh = makeMesh(it.type, it.dir, it.x, it.z);
        machines.set(`${it.x},${it.z}`, {
          type: it.type,
          dir: it.dir,
          queue: Array.isArray(it.queue) ? it.queue : [],
          mesh,
        });
      }
    } catch (_) {}
  }

  load();

  const api = {
    state,

    setTool(tool) {
      state.tool = tool;
    },

    rotateDir() {
      state.dir = (state.dir + 1) % 4;
      onHud(state, machines.size);
    },

    place(gx, gz) {
      const key = `${gx},${gz}`;
      if (machines.has(key)) return false;

      const cost = SPECS[state.tool].cost;
      if (state.ore < cost) return false;

      state.ore -= cost;
      const mesh = makeMesh(state.tool, state.dir, gx, gz);
      machines.set(key, {
        type: state.tool,
        dir: state.dir,
        queue: [],
        mesh,
      });
      save();
      onHud(state, machines.size);
      return true;
    },

    remove(gx, gz) {
      const key = `${gx},${gz}`;
      const m = machines.get(key);
      if (!m) return false;
      scene.remove(m.mesh);
      machines.delete(key);
      state.ore += SPECS[m.type].cost;
      save();
      onHud(state, machines.size);
      return true;
    },

    tick(dt) {
      acc += dt;
      if (acc < 0.75) return;
      acc = 0;

      for (const [key, m] of machines.entries()) {
        if (m.type !== 'miner') continue;
        const [x, z] = key.split(',').map(Number);
        const [dx, dz] = DIRS[m.dir];
        const next = machines.get(`${x + dx},${z + dz}`);
        if (next && next.queue.length < 4) {
          next.queue.push('ore');
        } else {
          state.ore += 1;
        }
      }

      const moves = [];
      for (const [key, m] of machines.entries()) {
        if (m.type !== 'belt' || m.queue.length === 0) continue;
        const [x, z] = key.split(',').map(Number);
        const [dx, dz] = DIRS[m.dir];
        const nextKey = `${x + dx},${z + dz}`;
        const next = machines.get(nextKey);
        if (next && next.queue.length < 4) {
          moves.push({ from: m, to: next, item: m.queue[0] });
        }
      }
      for (const mv of moves) {
        mv.from.queue.shift();
        mv.to.queue.push(mv.item);
      }

      for (const m of machines.values()) {
        if (m.type !== 'smelter') continue;
        const oreCount = m.queue.filter((i) => i === 'ore').length;
        if (oreCount >= 2) {
          let removed = 0;
          m.queue = m.queue.filter((i) => {
            if (i === 'ore' && removed < 2) {
              removed++;
              return false;
            }
            return true;
          });
          state.plate += 1;
        }
      }

      save();
      onHud(state, machines.size);
    },

    resetSave() {
      localStorage.removeItem('tezforge_save_v1');
      for (const m of machines.values()) scene.remove(m.mesh);
      machines.clear();
      state.ore = 25;
      state.plate = 0;
      onHud(state, 0);
    },
  };

  onHud(state, machines.size);
  return api;
}
