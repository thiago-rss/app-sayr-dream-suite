/**
 * dream-i18n.js — 6 idiomas (PT/EN/ES/FR/AR-RTL/TR) e 16 temas Atelier WCAG AA/AAA
 * em paridade com o Sayr Audio Labs.
 */

export const DREAM_THEMES = [
  { id: 'abyssal_dichroic', label: '✦ Abyssal Dichroic (Dream)' },
  { id: 'obsidian_mercury', label: '✦ Obsidian Mercury (Dream)' },
  { id: 'solar_caustic', label: '✦ Solar Caustic (Dream Claro)' },
  { id: 'astral_velvet', label: '✦ Astral Velvet (Dream)' },
  { id: 'damascus_oud', label: 'Damascus Oud (Labs)' },
  { id: 'cairo_night', label: 'Cairo Night (Labs)' },
  { id: 'istanbul_ebony', label: 'Istanbul Ebony (Labs)' },
  { id: 'baghdad_cedar', label: 'Baghdad Cedar (Labs)' },
  { id: 'isfahan_lapis', label: 'Isfahan Lapis (Labs)' },
  { id: 'aleppo_obsidian', label: 'Aleppo Obsidian (Labs)' },
  { id: 'chiaroscuro', label: 'Chiaroscuro AAA (Labs)' },
  { id: 'samarqand_teal', label: 'Samarqand Teal (Labs)' },
  { id: 'fez_ivory', label: 'Fez Ivory (Claro)' },
  { id: 'tezhip_parchment', label: 'Tezhip Parchment (Claro)' },
  { id: 'kufic_linen', label: 'Kufic Linen (Claro)' },
  { id: 'andalus_sand', label: 'Andalus Sand (Claro)' },
  { id: 'cordoba_stone', label: 'Cordoba Stone (Claro)' },
  { id: 'nile_papyrus', label: 'Nile Papyrus (Claro)' },
  { id: 'levant_marble', label: 'Levant Marble (Claro)' },
  { id: 'bosphorus_day', label: 'Bosphorus Day (Claro)' }
];

export const DREAM_LANGS = {
  pt: {
    dir: 'ltr',
    statusReady: '4 Motores Conectados',
    clockPlay: '▶ Clock',
    clockStop: '■ Parar',
    tap: 'Tap',
    xyMacro: '🎛 XY Macro',
    radar3d: '🎧 3D HRTF',
    stage: '🎭 Palco',
    vault: '💼 Cofre',
    diag: '📊 Hub',
    patchbay: '🔗 Patchbay',
    xyHint: 'Arraste no pad para modular os 4 apps simultaneamente (X: Crosstalk/Gravidade/Quimera/Vida · Y: Cânone/Força/Arco/Velocidade).',
    radarHint: 'Posicione a fonte no campo 360° (fones recomendados) ou ative a auto-órbita.',
    stageHint: 'Dispare cenas multi-app em 1 clique ou navegue com Shift + ← / → no palco.',
    vaultHint: 'Salve, importe e exporte pacotes .sayrpack/v3 da Suite (validação anti-prototype-pollution).'
  },
  en: {
    dir: 'ltr',
    statusReady: '4 Engines Linked',
    clockPlay: '▶ Clock',
    clockStop: '■ Stop',
    tap: 'Tap',
    xyMacro: '🎛 XY Macro',
    radar3d: '🎧 3D HRTF',
    stage: '🎭 Stage',
    vault: '💼 Vault',
    diag: '📊 Hub',
    patchbay: '🔗 Patchbay',
    xyHint: 'Drag the pad to modulate all 4 engines at once (X: Crosstalk/Gravity/Chimera/Life · Y: Canon/Force/Bow/Speed).',
    radarHint: 'Position the sound source in 360° space (headphones recommended) or enable auto-orbit.',
    stageHint: 'Fire multi-app cues in 1 click or step live on stage with Shift + ← / →.',
    vaultHint: 'Save, import and export Suite .sayrpack/v3 bundles with anti-prototype-pollution validation.'
  },
  es: {
    dir: 'ltr',
    statusReady: '4 Motores Conectados',
    clockPlay: '▶ Reloj',
    clockStop: '■ Parar',
    tap: 'Tap',
    xyMacro: '🎛 XY Macro',
    radar3d: '🎧 3D HRTF',
    stage: '🎭 Escena',
    vault: '💼 Bóveda',
    diag: '📊 Hub',
    patchbay: '🔗 Patchbay',
    xyHint: 'Arrastra el pad para modular los 4 motores a la vez.',
    radarHint: 'Posiciona la fuente en 360° (auriculares recomendados) o activa auto-órbita.',
    stageHint: 'Dispara escenas multi-app en 1 clic o navega con Shift + ← / →.',
    vaultHint: 'Guarda, importa y exporta paquetes .sayrpack/v3 de la Suite.'
  },
  fr: {
    dir: 'ltr',
    statusReady: '4 Moteurs Connectés',
    clockPlay: '▶ Horloge',
    clockStop: '■ Stop',
    tap: 'Tap',
    xyMacro: '🎛 XY Macro',
    radar3d: '🎧 3D HRTF',
    stage: '🎭 Scène',
    vault: '💼 Coffre',
    diag: '📊 Hub',
    patchbay: '🔗 Patchbay',
    xyHint: 'Glissez sur le pad pour moduler les 4 moteurs simultanément.',
    radarHint: 'Positionnez la source sur 360° (casque recommandé) ou activez l’auto-orbite.',
    stageHint: 'Lancez des scènes multi-app en 1 clic ou naviguez avec Shift + ← / →.',
    vaultHint: 'Sauvegardez, importez et exportez des packs .sayrpack/v3 de la Suite.'
  },
  ar: {
    dir: 'rtl',
    statusReady: '٤ محركات متصلة',
    clockPlay: '▶ الساعة',
    clockStop: '■ إيقاف',
    tap: 'نبض',
    xyMacro: '🎛 ماكرو XY',
    radar3d: '🎧 ثلاثي الأبعاد',
    stage: '🎭 المسرح',
    vault: '💼 الخزنة',
    diag: '📊 المركز',
    patchbay: '🔗 التوصيل',
    xyHint: 'اسحب على اللوحة لتعديل المحركات الأربعة في وقت واحد.',
    radarHint: 'ضع مصدر الصوت في مجال ٣٦٠ درجة (يُنصح بسماعات الرأس).',
    stageHint: 'شغّل المشاهد بنقرة واحدة أو تنقّل عبر Shift + ← / →.',
    vaultHint: 'احفظ واستورد وصدّر حزم .sayrpack/v3 بأمان كامل.'
  },
  tr: {
    dir: 'ltr',
    statusReady: '4 Motor Bağlı',
    clockPlay: '▶ Saat',
    clockStop: '■ Durdur',
    tap: 'Tap',
    xyMacro: '🎛 XY Makro',
    radar3d: '🎧 3B HRTF',
    stage: '🎭 Sahne',
    vault: '💼 Kasa',
    diag: '📊 Merkez',
    patchbay: '🔗 Patchbay',
    xyHint: '4 motoru aynı anda modüle etmek için pedi sürükleyin.',
    radarHint: 'Ses kaynağını 360° alanda konumlandırın (kulaklık önerilir).',
    stageHint: 'Çoklu sahneleri tek tıkla tetikleyin veya Shift + ← / → ile geçin.',
    vaultHint: 'Suite .sayrpack/v3 paketlerini güvenle kaydedin, içe ve dışa aktarın.'
  }
};

export function getLangPack(langCode) {
  return DREAM_LANGS[langCode] || DREAM_LANGS.pt;
}
