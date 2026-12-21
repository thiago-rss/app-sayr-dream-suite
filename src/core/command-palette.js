/**
 * command-palette.js — Paleta de Comandos unificada (⌘K / Ctrl+K) + 3 Perfis de Início Rápido
 * 100% DOM nativo (zero innerHTML), navegação por teclado (↑/↓/Enter/Esc) e filtro instantâneo.
 */

export const ONBOARDING_PROFILES = [
  {
    id: 'oud-maqam',
    title: 'Perfil: Oudista & Maqam (24-TET + Hijaz)',
    subtitle: 'Layout 2×1 (Tape + Body), Hijaz Justo, 92 BPM e 3D HRTF suave',
    keywords: 'oud maqam hijaz 24-tet perfil onboarding',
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

export function filterCommands(commands, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return commands;
  const terms = q.split(/\s+/);
  return commands.filter((cmd) => {
    const hay = `${cmd.title} ${cmd.category || ''} ${cmd.subtitle || ''} ${cmd.keywords || ''}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export function mountCommandPalette({ commands = [], onRun = () => {} } = {}) {
  const backdrop = document.createElement('div');
  backdrop.id = 'dream-cmd-palette';
  backdrop.className = 'cmd-palette-backdrop';
  backdrop.hidden = true;

  const dialog = document.createElement('div');
  dialog.className = 'cmd-palette-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Paleta de Comandos Sayr Dream Suite');

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'cmd-palette-input';
  input.placeholder = 'Buscar comando, escala, tema, layout ou perfil (Esc fecha)…';
  input.setAttribute('aria-label', 'Buscar comando');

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

  function render() {
    list.replaceChildren();
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'cmd-palette-empty';
      empty.textContent = 'Nenhum comando encontrado.';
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

      const cat = document.createElement('span');
      cat.className = 'cmd-palette-cat';
      cat.textContent = cmd.category || 'Ação';

      btn.append(left, cat);
      btn.addEventListener('click', () => {
        close();
        cmd.run?.();
        onRun(cmd);
      });
      list.appendChild(btn);
    });
  }

  function open() {
    backdrop.hidden = false;
    input.value = '';
    filtered = commands.slice();
    activeIdx = 0;
    render();
    setTimeout(() => input.focus(), 10);
  }

  input.addEventListener('input', () => {
    filtered = filterCommands(commands, input.value);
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
