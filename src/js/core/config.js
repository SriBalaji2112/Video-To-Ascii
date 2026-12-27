/**
 * @fileoverview Static presets, character ramps, animation definitions, ratios, and key lists.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;

  const RAMPS = {
    standard: ' .:-=+*#%@',
    detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
    blocks: ' ░▒▓█',
    minimal: ' .:+*#',
    binary: ' 01',
    katakana: ' ･ｰｱｲｳｴｵｶｷｸｹｺ01#%'
  };

  const PRESETS = {
    neon: {
      label: 'Neon Pop',
      ramp: 'standard', customText: '', charSize: 9, charAspect: 0.62, lineHeight: 1.0,
      threshold: 6, invert: false, colorMode: 'rgb', bgColor: '#000000',
      colorStrength: 115, brightness: 0, contrast: 12, highlights: 0, saturation: 120, gamma: 1.0,
      edgeBoost: 0, glowAmount: 10, scanlines: 0, bgGhost: 0
    },
    terminal: {
      label: 'Matrix CRT',
      ramp: 'katakana', customText: '', charSize: 10, charAspect: 0.62, lineHeight: 1.0,
      threshold: 7, invert: false, colorMode: 'green', bgColor: '#020b04',
      colorStrength: 125, brightness: 0, contrast: 22, highlights: 0, saturation: 100, gamma: 0.95,
      edgeBoost: 15, glowAmount: 45, scanlines: 22, bgGhost: 0
    },
    blocks: {
      label: 'Pixel Blocks',
      ramp: 'blocks', customText: '', charSize: 10, charAspect: 0.60, lineHeight: 1.0,
      threshold: 4, invert: false, colorMode: 'rgb', bgColor: '#000000',
      colorStrength: 110, brightness: 2, contrast: 14, highlights: 0, saturation: 125, gamma: 1.0,
      edgeBoost: 0, glowAmount: 0, scanlines: 0, bgGhost: 0
    },
    amber: {
      label: 'Amber Retro',
      ramp: 'detailed', customText: '', charSize: 8, charAspect: 0.60, lineHeight: 1.0,
      threshold: 6, invert: false, colorMode: 'amber', bgColor: '#0d0802',
      colorStrength: 120, brightness: 0, contrast: 18, highlights: 0, saturation: 100, gamma: 1.0,
      edgeBoost: 10, glowAmount: 30, scanlines: 28, bgGhost: 0
    },
    paper: {
      label: 'Newsprint',
      ramp: 'standard', customText: '', charSize: 8, charAspect: 0.60, lineHeight: 1.0,
      threshold: 8, invert: true, colorMode: 'custom', customInkColor: '#18181b',
      bgColor: '#f3efe6', colorStrength: 105, brightness: 4, contrast: 16, highlights: 0, saturation: 100, gamma: 1.0,
      edgeBoost: 10, glowAmount: 0, scanlines: 0, bgGhost: 0
    },
    cyber: {
      label: 'Cyberpunk',
      ramp: 'standard', customText: '', charSize: 9, charAspect: 0.62, lineHeight: 1.0,
      threshold: 6, invert: false, colorMode: 'duotone', shadowColor: '#a855f7', highlightColor: '#22d3ee',
      bgColor: '#05040f', colorStrength: 120, brightness: 0, contrast: 20, highlights: 0, saturation: 120, gamma: 0.95,
      edgeBoost: 20, glowAmount: 35, scanlines: 12, bgGhost: 8
    }
  };

  const ASPECT_RATIOS = {
    'orig': null,
    '16:9': 16 / 9,
    '9:16': 9 / 16,
    '1:1':  1,
    '4:3':  4 / 3,
    '3:4':  3 / 4,
    '4:5':  4 / 5,
    '21:9': 21 / 9
  };

  const ANIM_DEFS = {
    fall:       { label: 'Fall & Settle', mode: 'in',   easing: 'bounce',    order: 'bottom-up',  stagger: 70, intensity: 100, speed: 1.0 },
    rise:       { label: 'Rise Up',       mode: 'in',   easing: 'easeOut',   order: 'top-down',   stagger: 65, intensity: 100, speed: 1.0 },
    typewriter: { label: 'Typewriter',    mode: 'in',   easing: 'linear',    order: 'top-down',   stagger: 85, intensity: 100, speed: 1.0 },
    matrix:     { label: 'Matrix Drop',   mode: 'in',   easing: 'easeOut',   order: 'bottom-up',  stagger: 75, intensity: 100, speed: 1.2 },
    bounce:     { label: 'Pop & Bounce',  mode: 'in',   easing: 'elastic',   order: 'center-out', stagger: 60, intensity: 120, speed: 1.0 },
    scatter:    { label: 'Scatter In',    mode: 'in',   easing: 'easeOut',   order: 'random',     stagger: 55, intensity: 100, speed: 1.0 },
    slide:      { label: 'Slide Sweep',   mode: 'in',   easing: 'easeOut',   order: 'top-down',   stagger: 70, intensity: 100, speed: 1.0 },
    glitch:     { label: 'Glitch Decode', mode: 'in',   easing: 'easeOut',   order: 'random',     stagger: 65, intensity: 110, speed: 1.5 },
    wave:       { label: 'Wave Ripple',   mode: 'loop', easing: 'easeInOut', order: 'left-right', stagger: 40, intensity: 100, speed: 1.2 },
    pulse:      { label: 'Pulse Glow',    mode: 'loop', easing: 'easeInOut', order: 'center-out', stagger: 40, intensity: 110, speed: 1.3 },
    spiral:     { label: 'Spiral Vortex', mode: 'in',   easing: 'easeOut',   order: 'center-out', stagger: 55, intensity: 100, speed: 1.0 },
    curtain:    { label: 'Split Curtain', mode: 'in',   easing: 'easeOut',   order: 'center-out', stagger: 60, intensity: 100, speed: 1.0 },
    zoom:       { label: 'Zoom Fly-In',   mode: 'in',   easing: 'easeOut',   order: 'center-out', stagger: 55, intensity: 110, speed: 1.0 },
    shutter:    { label: 'Blinds Shutter',mode: 'in',   easing: 'bounce',    order: 'top-down',   stagger: 65, intensity: 100, speed: 1.0 },
    shake:      { label: 'Kinetic Shake', mode: 'loop', easing: 'linear',    order: 'random',     stagger: 20, intensity: 100, speed: 1.4 },
    swirl:      { label: 'Twist Swirl',   mode: 'in',   easing: 'easeInOut', order: 'center-out', stagger: 45, intensity: 100, speed: 1.0 },
    snow:       { label: 'Snow Drift',    mode: 'in',   easing: 'easeOut',   order: 'bottom-up',  stagger: 75, intensity: 100, speed: 1.0 },
    rgbSplit:   { label: 'Chromatic RGB', mode: 'loop', easing: 'easeInOut', order: 'top-down',   stagger: 35, intensity: 100, speed: 1.3 },
    fire:       { label: 'Ember Rise',    mode: 'in',   easing: 'easeOut',   order: 'bottom-up',  stagger: 70, intensity: 110, speed: 1.0 },
    morph:      { label: 'Pixel Morph',   mode: 'in',   easing: 'elastic',   order: 'left-right', stagger: 65, intensity: 100, speed: 1.2 },
    textZoom:   { label: 'Text Zoom Out', mode: 'in',   easing: 'easeOut',   order: 'center-out', stagger: 20, intensity: 100, speed: 1.0 },
    textZoomIn: { label: 'Zoom Into Text',mode: 'in',   easing: 'easeInOut', order: 'center-out', stagger: 20, intensity: 100, speed: 1.0 },
    vortexOut:  { label: 'Vortex Burst',  mode: 'in',   easing: 'easeOut',   order: 'center-out', stagger: 50, intensity: 110, speed: 1.0 },
    radar:      { label: 'Radar Sweep',   mode: 'in',   easing: 'linear',    order: 'center-out', stagger: 75, intensity: 100, speed: 1.0 },
    iris:       { label: 'Iris Aperture', mode: 'in',   easing: 'easeOut',   order: 'center-out', stagger: 65, intensity: 100, speed: 1.0 },
    checker:    { label: 'Checker Flip',  mode: 'in',   easing: 'elastic',   order: 'left-right', stagger: 60, intensity: 100, speed: 1.0 },
    scanDrop:   { label: 'Scanline Build',mode: 'in',   easing: 'linear',    order: 'top-down',   stagger: 85, intensity: 100, speed: 1.0 },
    heartbeat:  { label: 'Double Beat',   mode: 'loop', easing: 'easeInOut', order: 'center-out', stagger: 25, intensity: 110, speed: 1.1 },
    rainBounce: { label: 'Bounce Rain',   mode: 'in',   easing: 'bounce',    order: 'random',     stagger: 75, intensity: 105, speed: 1.0 },
    neonFlicker:{ label: 'Neon Flicker',  mode: 'in',   easing: 'linear',    order: 'random',     stagger: 55, intensity: 100, speed: 1.2 }
  };

  const MORE_ANIM_SET = new Set(['spiral', 'curtain', 'zoom', 'shutter', 'shake', 'swirl', 'snow', 'rgbSplit', 'fire', 'morph']);
  const MORE_ANIM_SET_2 = new Set(['textZoom', 'textZoomIn', 'vortexOut', 'radar', 'iris', 'checker', 'scanDrop', 'heartbeat', 'rainBounce', 'neonFlicker']);

  const MATRIX_GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ01#@%';
  const GLITCH_GLYPHS = '!@#$%^&*?<>/\\|01+=~';
  const MORPH_GLYPHS = '░▒▓█*#+=';

  const MAX_GRID_CELLS = 42000;
  const MAX_HISTORY = 80;
  const HISTORY_STATE_KEYS = [
    'trimIn', 'trimOut',
    'selectedClipId', 'selectedKfId', 'kfEasing', 'transformTarget', 'aspectRatio',
    'activePreset', 'ramp', 'customText', 'charSize', 'charAspect', 'lineHeight',
    'threshold', 'fontFamily', 'fontWeight', 'invert',
    'colorMode', 'shadowColor', 'highlightColor', 'customInkColor', 'bgColor',
    'colorStrength', 'brightness', 'contrast', 'highlights', 'saturation', 'gamma',
    'edgeBoost', 'glowAmount', 'scanlines', 'bgGhost',
    'flipH', 'flipV', 'watermarkText', 'watermarkPos', 'watermarkOpacity',
    'selectedAnimId'
  ];

  const KF_SHARED_PROPS = new Set(['charSize', 'brightness', 'contrast', 'highlights', 'saturation', 'glowAmount']);

  const ORIG_PROP_MAP = {
    scale: 'origScale',
    posX: 'origPosX',
    posY: 'origPosY',
    rotate: 'origRotate',
    opacity: 'origOpacity'
  };

  const INSPECTOR_TAB_TITLES = {
    edit: 'Edit & Ratio',
    ascii: 'ASCII Text',
    color: 'Color Adjust',
    animate: 'Animations',
    fx: 'FX & Overlay'
  };

  AM.config = {
    RAMPS,
    PRESETS,
    ASPECT_RATIOS,
    ANIM_DEFS,
    MORE_ANIM_SET,
    MORE_ANIM_SET_2,
    MATRIX_GLYPHS,
    GLITCH_GLYPHS,
    MORPH_GLYPHS,
    MAX_GRID_CELLS,
    MAX_HISTORY,
    HISTORY_STATE_KEYS,
    KF_SHARED_PROPS,
    ORIG_PROP_MAP,
    INSPECTOR_TAB_TITLES
  };
})();
