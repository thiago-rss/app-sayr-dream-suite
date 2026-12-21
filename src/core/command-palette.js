/**
 * command-palette.js — Command Deck ⌘K v2 (comandos paramétricos, atalhos visíveis,
 * recentes e 3 Perfis de Início Rápido). 100% DOM nativo (zero innerHTML).
 */

const RECENTS_KEY = 'sayr-dream-suite:cmd-recents:v1';

export const ONBOARDING_PROFILES = [
  {
    id: 'oud-maqam',
    title: 'Perfil: Oudista & Maqam (24-TET + Hijaz)',
    subtitle: 'Layout 2×1 (Tape + Body), Hijaz Justo, 92 BPM e 3D HRTF suave',
    keywords: 'oud maqam hijaz 24-tet perfil onboarding',
    shortcut: 'Perfil 1',
    config: {
      layout: 'split',
      primaryApp: 'tape',
      secondaryApp: 'body',
      scalaPreset: 'hijaz-just',
      bpm: 92,
      macroX: 0.38,
      macroY: 0.44,
      binaural: { enabled: true, azimuthDeg: 18, elevationDeg: 15, distance: 1.9, autoOrbitHz: 0.08 }
    }
  },
  {
    id: 'spectral-sculptor',
    title: 'Perfil: Escultor Espectral (Optic + Body)',
    subtitle: 'Layout 2×1 (Optic + Body), Bayati 24-TET, 78 BPM e textura contemplativa',
    keywords: 'optic espectro partitura body perfil onboarding',
    shortcut: 'Perfil 2',
    config: {
      layout: 'split',
      primaryApp: 'optic',
      secondaryApp: 'body',
      scalaPreset: 'bayati-24',
      bpm: 78,
      macroX: 0.62,
      macroY: 0.58,
      binaural: { enabled: true, azimuthDeg: -24, elevationDeg: 22, distance: 2.2, autoOrbitHz: 0.12 }
    }
  },
  {
    id: 'live-stage',
    title: 'Perfil: Performance ao Vivo (Matriz 2×2)',
    subtitle: 'Todos os 4 motores visíveis (2×2), 24-TET, 118 BPM e órbita 3D ativa',
    keywords: 'live palco quad 2x2 performance perfil onboarding',
    shortcut: 'Perfil 3',
    config: {
      layout: 'quad',
      primaryApp: 'kinetix',
      secondaryApp: 'tape',
      scalaPreset: '24-tet',
      bpm: 118,
      macroX: 0.52,
      macroY: 0.68,
      binaural: { enabled: true, azimuthDeg: 0, elevationDeg: 10, distance: 1.6, autoOrbitHz: 0.22 }
    }
  }
];

export function parseParametricCommand(rawQuery) {
  const q = String(rawQuery || '').trim();
  if (!q) return null;

  const bpmMatch = q.match(/^bpm\s+(\d{2,3})$/i);
  if (bpmMatch) {
    const bpm = Math.max(40, Math.min(220, Number(bpmMatch[1])));
    return { kind: 'bpm', value: bpm, title: `Definir Clock Mestre → ${bpm} BPM`, subtitle: 'Comando paramétrico direto', category: 'Param' };
  }

  const cueMatch = q.match(/^(?:cue|cena)\s+(\d+)$/i);
  if (cueMatch) {
    const idx = Math.max(1, Number(cueMatch[1]));
    return { kind: 'cue', value: idx - 1, title: `Disparar Cena #${idx} do Palco`, subtitle: 'Setlist recall imediato', category: 'Param' };
  }

  const b3dMatch = q.match(/^3d\s+(on|off|ativar|desativar)$/i);
  if (b3dMatch) {
    const enabled = /^(on|ativar)$/i.test(b3dMatch[1]);
    return { kind: '3d', value: enabled, title: `Binaural 3D HRTF → ${enabled ? 'ATIVO' : 'DESATIVADO'}`, subtitle: 'Espacialização global 360°', category: 'Param' };
  }

  const layMatch = q.match(/^layout\s+(1|2|4|single|split|quad)$/i);
  if (layMatch) {
    const tok = layMatch[1].toLowerCase();
    const layout = tok === '1' || tok === 'single' ? 'single' : tok === '2' || tok === 'split' ? 'split' : 'quad';
    return { kind: 'layout', value: layout, title: `Layout do Estúdio → ${layout.toUpperCase()}`, subtitle: 'Alterna matriz de instrumentos', category: 'Param' };
  }

  const rackMatch = q.match(/^rack\s+(on|off|xy|3d|patch|stage|vault|hub)$/i);
  if (rackMatch) {
    const arg = rackMatch[1].toLowerCase();
    return { kind: 'rack', value: arg, title: `Cockpit Rack → ${arg.toUpperCase()}`, subtitle: 'Abre/fecha ou muda aba do rack inferior', category: 'Param' };
  }

  return null;
}

export function filterCommands(commands, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return commands;
  const terms = q.split(/\s+/);
  return commands.filter((cmd) => {
    const hay = `${cmd.title} ${cmd.category || ''} ${cmd.subtitle || ''} ${cmd.keywords || ''} ${cmd.shortcut || ''}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

function loadRecents() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveRecent(title) {
  try {
    const cur = loadRecents().filter((t) => t !== title);
    cur.unshift(title);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(cur.slice(0, 5)));
  } catch { /* ignore */ }
}

export function mountCommandPalette({ commands = [], onParametric = () => {}, onRun = () => {} } = {}) {
  const backdrop = document.createElement('div');
  backdrop.id = 'dream-cmd-palette';
  backdrop.className = 'cmd-palette-backdrop';
  backdrop.hidden = true;

  const dialog = document.createElement('div');
  dialog.className = 'cmd-palette-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Command Deck Sayr Dream Suite');

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'cmd-palette-input';
  input.placeholder = 'Comando ou parâmetro: "bpm 112", "cue 2", "3d on", "rack patch", "hijaz", "cairo"…';
  input.setAttribute('aria-label', 'Buscar comando ou parâmetro');

  const list = document.createElement('div');
  list.className = 'cmd-palette-list';

  dialog.append(input, list);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  let filtered = commands.slice();
  let activeIdx = 0;

  function close() {
    backdrop.hidden = true;
  }

  function computeList(query) {
    const q = String(query || '').trim();
    const paramCmd = parseParametricCommand(q);
    const matched = filterCommands(commands, q);
    if (!q) {
      const recents = loadRecents();
      const recentItems = recents
        .map((t) => commands.find((c) => c.title === t))
        .filter(Boolean)
        .map((c) => ({ ...c, category: 'Recente' }));
      const rest = matched.filter((c) => !recents.includes(c.title));
      return [...recentItems, ...rest];
    }
    if (paramCmd) {
      return [{ ...paramCmd, run: () => onParametric(paramCmd) }, ...matched];
    }
    return matched;
  }

  function render() {
    list.replaceChildren();
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'cmd-palette-empty';
      empty.textContent = 'Nenhum comando encontrado. Tente "bpm 110", "cue 2", "3d on" ou "hijaz".';
      list.appendChild(empty);
      return;
    }
    filtered.slice(0, 14).forEach((cmd, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-palette-item' + (idx === activeIdx ? ' is-selected' : '');

      const left = document.createElement('div');
      left.className = 'cmd-palette-text';
      const title = document.createElement('strong');
      title.textContent = cmd.title;
      left.appendChild(title);
      if (cmd.subtitle) {
        const sub = document.createElement('span');
        sub.textContent = cmd.subtitle;
        left.appendChild(sub);
      }

      const right = document.createElement('div');
      right.className = 'cmd-palette-meta';
      if (cmd.shortcut) {
        const kbd = document.createElement('kbd');
        kbd.className = 'cmd-palette-kbd';
        kbd.textContent = cmd.shortcut;
        right.appendChild(kbd);
      }
      const cat = document.createElement('span');
      cat.className = 'cmd-palette-cat';
      cat.textContent = cmd.category || 'Ação';
      right.appendChild(cat);

      btn.append(left, right);
      btn.addEventListener('click', () => {
        close();
        saveRecent(cmd.title);
        cmd.run?.();
        onRun(cmd);
      });
      list.appendChild(btn);
    });
  }

  function open() {
    backdrop.hidden = false;
    input.value = '';
    filtered = computeList('');
    activeIdx = 0;
    render();
    setTimeout(() => input.focus(), 10);
  }

  input.addEventListener('input', () => {
    filtered = computeList(input.value);
    activeIdx = 0;
    render();
  });

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      close();
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (filtered.length > 0) {
        activeIdx = (activeIdx + 1) % Math.min(14, filtered.length);
        render();
      }
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      const max = Math.min(14, filtered.length);
      if (max > 0) {
        activeIdx = (activeIdx - 1 + max) % max;
        render();
      }
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const chosen = filtered[activeIdx];
      if (chosen) {
        close();
        saveRecent(chosen.title);
        chosen.run?.();
        onRun(chosen);
      }
    }
  });

  backdrop.addEventListener('click', (ev) => {
    if (ev.target === backdrop) close();
  });

  window.addEventListener('keydown', (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      if (backdrop.hidden) open();
      else close();
    }
  });

  return { open, close };
}
