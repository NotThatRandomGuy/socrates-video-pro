'use strict';
// Validate a copy before touching the live project or its undo history.
const ProjectValidation = (() => {
  function validate(data) {
    let nodes = 0;
    function walk(value, depth = 0) {
      if (++nodes > 500000 || depth > 24) throw Error('Project is too complex to open safely');
      if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Project contains an invalid number');
      if (['function', 'symbol', 'bigint', 'undefined'].includes(typeof value)) throw Error('Project contains unsupported data');
      if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) {
        if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('Project contains an unsafe property');
        walk(child, depth + 1);
      }
    }
    walk(data);
    if (!data || !data.project || typeof data.project !== 'object' || Array.isArray(data.project)) throw Error('Not a valid project file');
    if (data.app && data.app !== 'VideoEditorPro') throw Error('This file belongs to another application');
    if (data.version !== undefined && (!Number.isInteger(data.version) || data.version < 1 || data.version > 2)) throw Error('Unsupported project format version');
    if (data.luts !== undefined && (!data.luts || (Array.isArray(data.luts) && data.luts.some(v=>typeof v !== 'string')) || typeof data.luts !== 'object' || Object.values(data.luts).some(v => typeof v !== 'string'))) throw Error('Invalid color lookup tables');
    if (data.mix !== undefined && (!data.mix || typeof data.mix.volume !== 'number' || data.mix.volume < 0 || data.mix.volume > 1.5 || typeof data.mix.muted !== 'boolean')) throw Error('Invalid master mix');
    if (data.view !== undefined && (!data.view || typeof data.view !== 'object' || Array.isArray(data.view))) throw Error('Invalid project view');
    if(data.legacyLUTNames !== undefined && (!Array.isArray(data.legacyLUTNames) || data.legacyLUTNames.some(n=>typeof n!=='string'))) throw Error('Invalid legacy LUT references');
    const copy = U.deepClone(data), p = copy.project;
    if (Array.isArray(copy.luts)) {
      copy.legacyLUTNames=[...new Set([...(copy.legacyLUTNames || []),...copy.luts])];
      copy.luts={};
    }
    if (p.tracks !== undefined && !Array.isArray(p.tracks)) throw Error('Invalid project tracks');
    for (const t of p.tracks || []) if (!t || !['video','audio'].includes(t.kind) || !Array.isArray(t.clips)) throw Error('Invalid track');
    for (const t of p.tracks || []) for (const c of t.clips) if (!c || typeof c !== 'object' || Array.isArray(c)) throw Error('Invalid clip');
    Model.normalizeProject(p);
    const number = (v, min, max, name) => { if (!Number.isFinite(v) || v < min || v > max) throw Error('Invalid ' + name); };
    number(p.width, 2, 8192, 'canvas width'); number(p.height, 2, 8192, 'canvas height'); number(p.fps, 1, 120, 'frame rate');
    if (!Number.isInteger(p.width) || !Number.isInteger(p.height)) throw Error('Canvas dimensions must be whole numbers');
    if (typeof p.name !== 'string' || typeof p.background !== 'string' || !Array.isArray(p.markers)) throw Error('Invalid project properties');
    if (p.canvasCrop) {
      const c = p.canvasCrop; number(c.sourceWidth, p.width, 8192, 'original width'); number(c.sourceHeight, p.height, 8192, 'original height');
      number(c.x, 0, c.sourceWidth - p.width, 'crop position'); number(c.y, 0, c.sourceHeight - p.height, 'crop position');
    }
    const ids = new Set();
    function identity(id) { if (typeof id !== 'string' || !id || ids.has(id)) throw Error('Duplicate or invalid project identifier'); ids.add(id); }
    function shape(value, defaults, label) {
      for (const [key, def] of Object.entries(defaults)) {
        const v = value?.[key]; if (def === null) continue;
        if (Array.isArray(def)) { if (!Array.isArray(v)) throw Error('Invalid ' + label + '.' + key); }
        else if (typeof def === 'object') { if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Invalid ' + label + '.' + key); shape(v, def, label + '.' + key); }
        else if (typeof def !== typeof v) throw Error('Invalid ' + label + '.' + key);
      }
    }
    for (const t of p.tracks) {
      identity(t.id); shape(t, Model.newTrack(t.kind), 'track'); number(t.volume, 0, 10, 'track volume'); number(t.pan, -1, 1, 'track pan'); number(t.height, 20, 1000, 'track height');
      for (const c of t.clips) {
        identity(c.id); if (!CLIP_KINDS.includes(c.kind) || (t.kind === 'audio') !== (c.kind === 'audio')) throw Error('Clip is on an incompatible track');
        shape(c, Model.newClip(c.kind), 'clip');
        number(c.start, 0, 864000, 'clip start'); number(c.duration, Number.MIN_VALUE, 864000, 'clip duration'); number(c.speed, .05, 16, 'speed'); number(c.offset, 0, 864000, 'source offset'); number(c.sourceDuration, 0, 864000, 'source duration');
        if (c.mediaId !== null && (typeof c.mediaId !== 'string' || !c.mediaId)) throw Error('Invalid media identifier');
        for (const transition of [c.transitionIn, c.transitionOut]) {
          if (!TRANSITION_TYPES.includes(transition.type)) throw Error('Invalid transition');
          number(transition.duration, 0, 864000, 'transition duration');
        }
        if (c.keyframes === null || typeof c.keyframes !== 'object' || Array.isArray(c.keyframes)) throw Error('Invalid keyframe data');
        if (c.linkId !== null && typeof c.linkId !== 'string') throw Error('Invalid clip link');
        const sf=c.shortForm;
        number(sf.rotationX,-80,80,'3D rotation');number(sf.rotationY,-80,80,'3D rotation');number(sf.depth,-10000,10000,'3D depth');number(sf.blurSamples,1,8,'motion blur samples');
        if(sf.maskKeys.length>1000)throw Error('Too many mask outlines');
        for(const key of sf.maskKeys){
          number(key.t,-864000,864000,'mask time');
          if(!Array.isArray(key.points)||key.points.length<3||key.points.length>128)throw Error('Invalid mask outline');
          for(const point of key.points){if(!Array.isArray(point)||point.length!==2)throw Error('Invalid mask point');point.forEach(v=>number(v,0,1,'mask coordinate'));}
        }
        sf.maskKeys.sort((a,b)=>a.t-b.t);
        if (c.shape) {
          number(c.shape.points, 3, 512, 'shape point count');
          number(c.shape.width, 1, 8192, 'shape width'); number(c.shape.height, 1, 8192, 'shape height');
        }
        for (const [value, keys] of [[c.shape, ['fill','fill2']], [c.solid, ['color','color2']], [c.text, ['color','color2']]]) {
          if (value?.gradient && keys.some(k => !CSS.supports('color', value[k]))) throw Error('Invalid gradient color');
        }
        const effectIds = new Set();
        for (const fx of c.effects) { if (!fx || !Object.hasOwn(EFFECT_DEFS, fx.type)) throw Error('Unknown effect'); shape(fx, Model.newEffect(fx.type), 'effect');
          if (typeof fx.id !== 'string' || !fx.id || effectIds.has(fx.id)) throw Error('Duplicate or missing effect identifier');
          effectIds.add(fx.id); }
        for (const [path, keys] of Object.entries(c.keyframes)) {
          if (!KF.KEYABLE.includes(path) && !/^fx\.[\w-]+\.[\w]+$/.test(path)) throw Error('Invalid animated property');
          if (!Array.isArray(keys)) throw Error('Invalid keyframes');
          for (const k of keys) { if (!k || typeof k !== 'object') throw Error('Invalid keyframe'); number(k.t, -864000, 864000, 'keyframe time'); number(k.v, -1e9, 1e9, 'keyframe value'); }
          keys.sort((a, b) => a.t - b.t);
        }
      }
    }
    for (const m of p.markers) { identity(m.id); number(m.time, 0, 864000, 'marker time'); if (typeof m.name !== 'string') throw Error('Invalid marker'); }
    for (const edge of ['inPoint', 'outPoint']) if (p[edge] !== null) number(p[edge], 0, 864000, edge);
    if (p.inPoint !== null && p.outPoint !== null && p.outPoint <= p.inPoint) throw Error('Out point must follow In point');
    if (copy.media !== undefined && !Array.isArray(copy.media)) throw Error('Invalid media list');
    const mediaIds = new Set();
    for (const m of copy.media || []) {
      if (!m || typeof m.id !== 'string' || !m.id || mediaIds.has(m.id) || typeof m.name !== 'string' || !['video','audio','image'].includes(m.type)) throw Error('Invalid media reference');
      if(m.studioPNG!==undefined && (m.type!=='image'||typeof m.studioPNG!=='string'||m.studioPNG.length>128*1024*1024||!m.studioPNG.startsWith('data:image/png;base64,iVBORw0KGgo')))throw Error('Invalid embedded timeline artwork');
      mediaIds.add(m.id);
      if (m.tags !== undefined && (!Array.isArray(m.tags) || m.tags.some(t => typeof t !== 'string'))) throw Error('Invalid media tags');
      for (const key of ['width','height','duration','size']) if (m[key] !== undefined) number(m[key], 0, Number.MAX_SAFE_INTEGER, 'media ' + key);
    }
    return copy;
  }
  return { validate };
})();
