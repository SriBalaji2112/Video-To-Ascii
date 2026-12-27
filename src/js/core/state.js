/**
 * @fileoverview Shared DOM canvas references, media elements, central editor state, and runtime buffers.
 */
(() => {
  'use strict';

  const AM = window.AsciiMagic;
  const { $ } = AM.core;

  // Stage & Offscreen Canvases
  const out = $('out');
  const ctx = out.getContext('2d', { alpha: false });
  const compareCanvas = $('compareCanvas');
  const cctx = compareCanvas.getContext('2d', { alpha: false });

  const smallCanvas = document.createElement('canvas');
  const sctx = smallCanvas.getContext('2d', { willReadFrequently: true });

  const glyphCanvas = document.createElement('canvas');
  const gctx = glyphCanvas.getContext('2d');

  const tintCanvas = document.createElement('canvas');
  const tctx = tintCanvas.getContext('2d');

  const bloomCanvas = document.createElement('canvas');
  const bctx = bloomCanvas.getContext('2d');

  const demoCanvas = document.createElement('canvas');
  const dctx = demoCanvas.getContext('2d');
  demoCanvas.width = 960;
  demoCanvas.height = 540;

  const scanPatternCanvas = document.createElement('canvas');
  scanPatternCanvas.width = 4;
  scanPatternCanvas.height = 4;
  const spCtx = scanPatternCanvas.getContext('2d');
  spCtx.fillStyle = 'rgba(0,0,0,0.85)';
  spCtx.fillRect(0, 0, 4, 2);
  const scanPattern = ctx.createPattern(scanPatternCanvas, 'repeat');

  // Media Sources
  const video = document.createElement('video');
  video.muted = true;
  video.loop = false;
  video.playsInline = true;

  const stillImg = new Image();

  AM.dom = {
    out, ctx,
    compareCanvas, cctx,
    smallCanvas, sctx,
    glyphCanvas, gctx,
    tintCanvas, tctx,
    bloomCanvas, bctx,
    demoCanvas, dctx,
    scanPatternCanvas, scanPattern,
    video, stillImg
  };

  // Serializable / Editable Project State
  AM.state = {
    sourceType: 'demo', // 'demo' | 'video' | 'image' | 'webcam'
    demoScene: 'orbs',
    fileName: 'Orbital Neon (Demo)',
    paused: false,
    loop: true,
    playTrimOnly: true,
    playbackRate: 1.0,
    muted: true,
    sourceDuration: 12.0,
    duration: 12.0,
    currentTime: 0,
    trimIn: 0,
    trimOut: 12.0,
    clips: [],
    selectedClipId: null,
    selectedKfId: null,
    autoKeyframe: true,
    kfEasing: 'easeInOut',
    transformTarget: 'both', // 'both' | 'orig' | 'ascii'
    aspectRatio: 'orig',     // 'orig' | '16:9' | '9:16' | '1:1' | '4:3' | '3:4' | '4:5' | '21:9'
    viewMode: 'ascii',       // 'ascii' | 'split' | 'orig'
    splitPct: 50,
    zoom: 'fit',
    maxDim: 960,
    targetFps: 25,

    activePreset: 'neon',
    ramp: 'standard',
    customText: '',
    charSize: 9,
    charAspect: 0.62,
    lineHeight: 1.0,
    threshold: 6,
    fontFamily: 'ui-monospace, monospace',
    fontWeight: '700',
    invert: false,

    colorMode: 'rgb',
    shadowColor: '#8b5cf6',
    highlightColor: '#22d3ee',
    customInkColor: '#18181b',
    bgColor: '#000000',
    colorStrength: 115,
    brightness: 0,
    contrast: 12,
    highlights: 0,
    saturation: 120,
    gamma: 1.0,

    edgeBoost: 0,
    glowAmount: 10,
    scanlines: 0,
    bgGhost: 0,
    flipH: false,
    flipV: false,
    watermarkText: '',
    watermarkPos: 'br',
    watermarkOpacity: 75,

    animations: [],
    selectedAnimId: null,
    showRegionBox: false
  };

  // Ephemeral Runtime Buffers & UI State
  AM.runtime = {
    moreLevel: 0,
    webcamStream: null,
    objectUrl: null,
    thumbTaskId: 0,
    uploadTaskId: 0,
    clipIdSeq: 1,
    kfIdSeq: 1,
    animIdSeq: 1,
    cachedVideoThumbs: [],
    activePlayClipId: null,
    lastRenderEnd: 0,
    lastRenderMs: 0,
    lastDemoTick: performance.now(),
    dirtyFrame: true,
    pendingVideoSeek: null,
    stageW: 640,
    stageH: 360,
    lastStageDw: 0,
    lastStageDh: 0,
    usableTrackW: 600,
    lastTcCur: '',
    lastTcDur: '',
    lastPlayheadX: -1,
    lastHudRes: '',
    lastHudGrid: '',
    lastSelectedKind: null, // 'clip' | 'kf' | 'anim' | null
    activeMobileSection: 'timeline',
    activeRecorder: null,
    exportCancelled: false,
    exportUrl: null,
    exportAnim: null
  };
})();
