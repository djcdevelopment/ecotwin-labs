// EcoTwin Blind Cold-Test Interactive Workbench (Zero innerHTML, Pure ES Module)
// Single Hero Split-Horizon Canvas + Composable Domain-Twin Switchboard + 3 Causal Sliders
// + Fused Quarter-by-Quarter Regime Strip + 1-Click Historical Analog Overlay.

import { CASE_DEFS, ColdTestRuntime } from './coldTestEngine.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function emitClarity(key, val) {
  if (typeof window.clarity === 'function') {
    try { window.clarity('set', key, String(val)); } catch (_) {}
  }
}

class ColdTestApp {
  constructor(runtime) {
    this.rt = runtime;
    this.activeCase = 'B'; // Lands on Case B (Bulk Mined Commodity — sharpest core hit)
    this.showActuals = true; // Round 1 unsealed: show honest hits & rebound misses by default
    this.showAnalog = false;
    this.activePhaseIdx = -1;
    this.hoverStep = null;
    this.activePresetId = null;

    this.states = {
      B: runtime.getDefaultState('B'),
      C: runtime.getDefaultState('C'),
      A: runtime.getDefaultState('A'),
    };
    this.results = {
      B: runtime.sealed.B,
      C: runtime.sealed.C,
      A: runtime.sealed.A,
    };
    this.analogs = {
      B: runtime.getHistoricalAnalog('B'),
      C: runtime.getHistoricalAnalog('C'),
      A: runtime.getHistoricalAnalog('A'),
    };

    this._cacheDom();
    this._bindStaticEvents();
    this.selectCase('B', false);
    this._setupResizeObserver();

    window.__ecotwinColdTest = {
      ready: true,
      getActiveCase: () => this.activeCase,
      selectCase: (id) => this.selectCase(id, true),
      toggleTwin: (twinId) => this.toggleTwin(twinId),
      applyPreset: (presetId) => this.applyPreset(presetId),
      toggleActuals: (on) => this.setActuals(on),
      toggleAnalog: (on) => this.setAnalog(on),
      resetSealed: () => this.resetActiveCase(),
      getSnapshot: () => ({
        caseId: this.activeCase,
        sealed: this.rt.sealed[this.activeCase].summary,
        live: this.results[this.activeCase].summary,
        cliff: this.results[this.activeCase].cliff,
        showActuals: this.showActuals,
        showAnalog: this.showAnalog,
      }),
    };
  }

  _cacheDom() {
    this.dom = {
      caseTabs: [...document.querySelectorAll('#case-tabs [data-case]')],
      topTrough: document.getElementById('top-trough'),
      topEnd: document.getElementById('top-end'),
      topDelta: document.getElementById('top-delta'),
      topCliffBadge: document.getElementById('top-cliff-badge'),

      domainBadge: document.getElementById('ct-domain-badge'),
      caseSubtitle: document.getElementById('ct-case-subtitle'),
      cueList: document.getElementById('ct-cue-list'),

      twinsActive: document.getElementById('ct-twins-active'),
      twinGrid: document.getElementById('ct-twin-grid'),

      sliderList: document.getElementById('ct-slider-list'),
      presetRow: document.getElementById('ct-preset-row'),
      btnReset: document.getElementById('btn-reset-sealed'),

      cliffStatus: document.getElementById('ct-cliff-status'),
      meterLabel: document.getElementById('ct-meter-label'),
      meterVal: document.getElementById('ct-meter-val'),
      meterFill: document.getElementById('ct-meter-fill'),
      meterThresh: document.getElementById('ct-meter-threshold'),
      meterNote: document.getElementById('ct-meter-note'),

      stageTitle: document.getElementById('ct-stage-title'),
      legActual: document.getElementById('ct-leg-actual'),
      legActualText: document.getElementById('ct-leg-actual-text'),
      legAnalog: document.getElementById('ct-leg-analog'),
      legAnalogText: document.getElementById('ct-leg-analog-text'),
      btnActuals: document.getElementById('btn-actuals-toggle'),
      btnAnalog: document.getElementById('btn-analog-toggle'),
      deepLink: document.getElementById('link-deep-lab'),

      kpiPeak: document.getElementById('kpi-peak'),
      kpiSealedTrough: document.getElementById('kpi-sealed-trough'),
      kpiLiveTrough: document.getElementById('kpi-live-trough'),
      kpiLiveEnd: document.getElementById('kpi-live-end'),
      kpiShiftLabel: document.getElementById('kpi-shift-label'),
      kpiShift: document.getElementById('kpi-shift'),

      canvasWrap: document.getElementById('ct-canvas-wrap'),
      canvas: document.getElementById('ct-hero-canvas'),
      hoverReadout: document.getElementById('ct-hover-readout'),

      regimeStrip: document.getElementById('ct-regime-strip'),
      thesisTag: document.getElementById('ct-thesis-tag'),
      thesisText: document.getElementById('ct-thesis-text'),
    };
    this.ctx = this.dom.canvas.getContext('2d');
  }

  _bindStaticEvents() {
    for (const btn of this.dom.caseTabs) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.case;
        if (id && id !== this.activeCase) {
          this.selectCase(id, true);
        }
      });
    }

    this.dom.btnReset.addEventListener('click', () => this.resetActiveCase());
    this.dom.btnActuals.addEventListener('click', () => this.setActuals(!this.showActuals));
    this.dom.btnAnalog.addEventListener('click', () => this.setAnalog(!this.showAnalog));

    this.dom.canvas.addEventListener('mousemove', (ev) => this._onCanvasMove(ev));
    this.dom.canvas.addEventListener('mouseleave', () => {
      if (this.hoverStep !== null) {
        this.hoverStep = null;
        this.dom.hoverReadout.classList.add('hidden');
        this._drawCanvas();
      }
    });
  }

  _setupResizeObserver() {
    const ro = new ResizeObserver(() => this._drawCanvas());
    ro.observe(this.dom.canvasWrap);
    window.addEventListener('resize', () => this._drawCanvas());
  }

  selectCase(caseId, track = true) {
    if (!CASE_DEFS[caseId]) return;
    this.activeCase = caseId;
    this.activePhaseIdx = -1;
    this.hoverStep = null;
    this.dom.hoverReadout.classList.add('hidden');

    for (const btn of this.dom.caseTabs) {
      const isAct = btn.dataset.case === caseId;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    }

    if (track) emitClarity('cold_test_case', caseId);
    this._rebuildLeftControls();
    this._rebuildRegimeStrip();
    this._recomputeAndRender();
  }

  resetActiveCase() {
    this.states[this.activeCase] = this.rt.getDefaultState(this.activeCase);
    this.activePresetId = null;
    this.activePhaseIdx = -1;
    emitClarity('cold_test_reset', this.activeCase);
    this._rebuildLeftControls();
    this._recomputeAndRender();
  }

  setActuals(enabled) {
    this.showActuals = Boolean(enabled);
    this.dom.btnActuals.setAttribute('aria-pressed', this.showActuals ? 'true' : 'false');
    this.dom.legActual.classList.toggle('hidden', !this.showActuals);
    emitClarity('cold_test_actuals', `${this.activeCase}:${this.showActuals ? 1 : 0}`);
    this._updateThesisBar();
    this._recomputeAndRender();
  }

  setAnalog(enabled) {
    this.showAnalog = Boolean(enabled);
    this.dom.btnAnalog.setAttribute('aria-pressed', this.showAnalog ? 'true' : 'false');
    this.dom.legAnalog.classList.toggle('hidden', !this.showAnalog);
    emitClarity('cold_test_analog', `${this.activeCase}:${this.showAnalog ? 1 : 0}`);
    this._drawCanvas();
  }

  toggleTwin(twinId) {
    const st = this.states[this.activeCase];
    if (!(twinId in st.twins)) return;
    st.twins[twinId] = !st.twins[twinId];
    this.activePresetId = null;
    emitClarity('cold_test_twin', `${this.activeCase}:${twinId}:${st.twins[twinId] ? 'on' : 'off'}`);
    this._syncTwinChips();
    this._syncPresets();
    this._recomputeAndRender();
  }

  applyPreset(presetId) {
    const def = CASE_DEFS[this.activeCase];
    const preset = def.presets.find((p) => p.id === presetId);
    if (!preset) return;
    const st = this.rt.getDefaultState(this.activeCase);
    for (const [k, v] of Object.entries(preset.values)) st.sliders[k] = v;
    if (preset.extra) st.extra = { ...preset.extra };
    this.states[this.activeCase] = st;
    this.activePresetId = presetId;
    emitClarity('cold_test_preset', `${this.activeCase}:${presetId}`);
    this._rebuildLeftControls();
    this._recomputeAndRender();
  }

  _rebuildLeftControls() {
    const def = CASE_DEFS[this.activeCase];
    const st = this.states[this.activeCase];
    const analog = this.analogs[this.activeCase];

    // 1. Cues & domain fit badge
    this.dom.domainBadge.textContent = def.domainBadge;
    this.dom.domainBadge.className = `ct-domain-badge ${def.domainFit}`;
    this.dom.caseSubtitle.textContent = def.subtitle;
    clearNode(this.dom.cueList);
    for (const c of def.cues) {
      this.dom.cueList.appendChild(el('li', '', c));
    }

    // 2. Composable Twin Switchboard
    clearNode(this.dom.twinGrid);
    for (const tw of def.twins) {
      const btn = el('button', 'ct-twin-chip');
      btn.type = 'button';
      btn.dataset.twinId = tw.id;
      const top = el('span', 'ct-twin-top');
      const led = el('span', 'ct-twin-led');
      led.style.backgroundColor = tw.color;
      led.style.color = tw.color;
      top.appendChild(led);
      top.appendChild(document.createTextNode(tw.name));
      btn.appendChild(top);
      btn.appendChild(el('span', 'ct-twin-role', tw.role));
      btn.addEventListener('click', () => this.toggleTwin(tw.id));
      this.dom.twinGrid.appendChild(btn);
    }
    this._syncTwinChips();

    // 3. Three Causal Sliders
    clearNode(this.dom.sliderList);
    this._sliderEls = {};
    for (const s of def.sliders) {
      const item = el('div', 'ct-slider-item');
      const head = el('div', 'ct-slider-head');
      const lbl = el('label', 'ct-slider-label', s.label);
      lbl.htmlFor = `slider-${s.key}`;
      const valSpan = el('span', 'ct-slider-val', s.fmt(st.sliders[s.key]));
      head.appendChild(lbl);
      head.appendChild(valSpan);

      const input = document.createElement('input');
      input.type = 'range';
      input.id = `slider-${s.key}`;
      input.className = 'ct-range';
      input.min = String(s.min);
      input.max = String(s.max);
      input.step = String(s.step);
      input.value = String(st.sliders[s.key]);
      input.addEventListener('input', () => {
        const v = Number(input.value);
        this.states[this.activeCase].sliders[s.key] = v;
        this.states[this.activeCase].extra = {};
        this.activePresetId = null;
        valSpan.textContent = s.fmt(v);
        valSpan.classList.toggle('modified', Math.abs(v - s.def) > 1e-6);
        this._syncPresets();
        this._recomputeAndRender();
      });
      input.addEventListener('change', () => {
        emitClarity('cold_test_slider', `${this.activeCase}:${s.key}`);
      });

      const cap = el('div', 'ct-slider-caption');
      cap.appendChild(el('span', '', s.lo));
      cap.appendChild(el('span', '', s.hi));

      item.appendChild(head);
      item.appendChild(input);
      item.appendChild(cap);
      this.dom.sliderList.appendChild(item);
      this._sliderEls[s.key] = { input, valSpan, def: s.def };
    }

    // 4. Counterfactual Preset Pills
    clearNode(this.dom.presetRow);
    for (const p of def.presets) {
      const b = el('button', 'ct-preset-btn', p.label);
      b.type = 'button';
      b.dataset.presetId = p.id;
      b.addEventListener('click', () => this.applyPreset(p.id));
      this.dom.presetRow.appendChild(b);
    }
    this._syncPresets();

    // Stage chrome
    this.dom.stageTitle.textContent = def.title;
    this.dom.deepLink.href = def.deepLinkHref;
    this.dom.deepLink.textContent = def.deepLinkLabel;
    this.dom.legActualText.textContent = def.reveal ? def.reveal.seriesLabel : 'Held-Out Actual';
    this.dom.legActual.classList.toggle('hidden', !this.showActuals);
    this.dom.btnActuals.setAttribute('aria-pressed', this.showActuals ? 'true' : 'false');
    this.dom.legAnalogText.textContent = analog ? analog.shortLabel : 'Historical Analog';
    this.dom.legAnalog.classList.toggle('hidden', !this.showAnalog);
    this.dom.btnAnalog.setAttribute('aria-pressed', this.showAnalog ? 'true' : 'false');
    this._updateThesisBar();
  }

  _syncTwinChips() {
    const def = CASE_DEFS[this.activeCase];
    const st = this.states[this.activeCase];
    let activeCount = 0;
    const highlightTwinId = this.activePhaseIdx >= 0 ? def.phases[this.activePhaseIdx]?.twinId : null;
    for (const chip of this.dom.twinGrid.querySelectorAll('.ct-twin-chip')) {
      const id = chip.dataset.twinId;
      const on = Boolean(st.twins[id]);
      if (on) activeCount++;
      chip.classList.toggle('off', !on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
      chip.classList.toggle('highlight', id === highlightTwinId);
    }
    this.dom.twinsActive.textContent = `${activeCount}/${def.twins.length} ACTIVE`;
  }

  _syncPresets() {
    for (const btn of this.dom.presetRow.querySelectorAll('.ct-preset-btn')) {
      btn.classList.toggle('active', btn.dataset.presetId === this.activePresetId);
    }
  }

  _rebuildRegimeStrip() {
    const def = CASE_DEFS[this.activeCase];
    clearNode(this.dom.regimeStrip);
    def.phases.forEach((ph, idx) => {
      const twin = def.twins.find((t) => t.id === ph.twinId);
      const seg = el('button', 'ct-regime-seg');
      seg.type = 'button';
      const weight = ph.end - ph.start + 1;
      seg.style.flex = `${weight} 1 0%`;
      if (twin) seg.style.borderTop = `2px solid ${twin.color}`;

      seg.appendChild(el('span', 'ct-seg-steps', `Q${ph.start}–Q${ph.end}`));
      seg.appendChild(el('span', 'ct-seg-name', ph.label));

      seg.addEventListener('mouseenter', () => {
        this.activePhaseIdx = idx;
        this._syncPhaseHighlights();
        this._drawCanvas();
      });
      seg.addEventListener('click', () => {
        this.activePhaseIdx = this.activePhaseIdx === idx ? -1 : idx;
        this._syncPhaseHighlights();
        this._drawCanvas();
      });
      this.dom.regimeStrip.appendChild(seg);
    });
    this.dom.regimeStrip.addEventListener('mouseleave', () => {
      this._syncPhaseHighlights();
      this._drawCanvas();
    });
  }

  _syncPhaseHighlights() {
    const segs = [...this.dom.regimeStrip.querySelectorAll('.ct-regime-seg')];
    segs.forEach((s, i) => s.classList.toggle('active', i === this.activePhaseIdx));
    this._syncTwinChips();
    this._updateThesisBar();
  }

  _updateThesisBar() {
    const def = CASE_DEFS[this.activeCase];
    if (this.activePhaseIdx >= 0 && def.phases[this.activePhaseIdx]) {
      const ph = def.phases[this.activePhaseIdx];
      this.dom.thesisTag.textContent = `Q${ph.start}–Q${ph.end} · ${ph.label.toUpperCase()}`;
      this.dom.thesisText.textContent = ph.thesis;
    } else if (this.showActuals && def.reveal) {
      this.dom.thesisTag.textContent = 'ROUND 1 REVEAL';
      this.dom.thesisText.textContent = def.reveal.postMortem;
    } else {
      this.dom.thesisTag.textContent = 'WHY WE PROJECT THIS';
      this.dom.thesisText.textContent = def.defaultThesis;
    }
  }

  _recomputeAndRender() {
    const id = this.activeCase;
    const res = this.rt.simulate(id, this.states[id]);
    const sealed = this.rt.sealed[id];
    this.results[id] = res;

    const liveS = res.summary;
    const sealS = sealed.summary;
    const dTrough = liveS.troughVal - sealS.troughVal;
    const dEnd = liveS.endVal - sealS.endVal;
    const isModified = Math.abs(dTrough) > 0.05 || Math.abs(dEnd) > 0.05;

    // Top bar telemetry (compact so 0 overflow at 1280px & 1440px)
    this.dom.topTrough.textContent = `${liveS.troughVal.toFixed(1)}`;
    this.dom.topEnd.textContent = `${liveS.endVal.toFixed(1)}`;
    this.dom.topDelta.textContent = isModified
      ? `${dTrough >= 0 ? '+' : ''}${dTrough.toFixed(1)}`
      : '0.0';

    const cliffText = res.cliff.status === 'tripped'
      ? 'CLIFF TRIPPED'
      : (res.cliff.status === 'stressed' ? 'STRESSED' : 'STABLE');
    this.dom.topCliffBadge.textContent = cliffText;
    this.dom.topCliffBadge.className = `regime-pill ct-cliff-${res.cliff.status}`;

    // Cliff Meter
    this.dom.cliffStatus.textContent = cliffText;
    this.dom.cliffStatus.className = `ct-cliff-tag ${res.cliff.status}`;
    this.dom.meterLabel.textContent = res.cliff.label;
    this.dom.meterVal.textContent = res.cliff.valueText;
    this.dom.meterFill.style.width = `${Math.max(4, Math.min(100, res.cliff.fillPct))}%`;
    this.dom.meterThresh.style.left = `${res.cliff.thresholdPct}%`;
    this.dom.meterNote.textContent = res.cliff.note;

    // KPI Strip
    const def = CASE_DEFS[id];
    this.dom.kpiPeak.textContent = `${def.peakRef.toFixed(1)}`;
    this.dom.kpiSealedTrough.textContent = `${sealS.troughVal.toFixed(1)} (${sealS.drawdownPct >= 0 ? '+' : ''}${sealS.drawdownPct}%)`;
    this.dom.kpiLiveTrough.textContent = `${liveS.troughVal.toFixed(1)} (${liveS.drawdownPct >= 0 ? '+' : ''}${liveS.drawdownPct}%)`;
    this.dom.kpiLiveEnd.textContent = `${liveS.endVal.toFixed(1)} @ Q${liveS.endStep}`;

    if (!isModified) {
      if (this.showActuals && def.reveal) {
        this.dom.kpiShiftLabel.textContent = 'ROUND 1 BLIND SCORE';
        this.dom.kpiShift.textContent = def.reveal.shortScore;
      } else {
        this.dom.kpiShiftLabel.textContent = 'COUNTERFACTUAL SHIFT';
        this.dom.kpiShift.textContent = 'Exact Sealed Baseline';
      }
      this.dom.kpiShift.className = 'ct-kpi-val emerald';
    } else {
      const signT = dTrough >= 0 ? '+' : '';
      const signE = dEnd >= 0 ? '+' : '';
      this.dom.kpiShiftLabel.textContent = 'COUNTERFACTUAL SHIFT';
      this.dom.kpiShift.textContent = `Trough ${signT}${dTrough.toFixed(1)} · End ${signE}${dEnd.toFixed(1)}`;
      this.dom.kpiShift.className = `ct-kpi-val ${dTrough >= 0 ? 'emerald' : 'rose'}`;
    }

    this._drawCanvas();
  }

  _getLayout(w, h) {
    return {
      padL: 48,
      padR: 26,
      padT: 26,
      padB: 32,
      plotW: Math.max(120, w - 74),
      plotH: Math.max(120, h - 58),
    };
  }

  _onCanvasMove(ev) {
    const rect = this.dom.canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const def = CASE_DEFS[this.activeCase];
    const lay = this._getLayout(rect.width, rect.height);
    if (x < lay.padL || x > lay.padL + lay.plotW) {
      if (this.hoverStep !== null) {
        this.hoverStep = null;
        this.dom.hoverReadout.classList.add('hidden');
        this._drawCanvas();
      }
      return;
    }
    const frac = (x - lay.padL) / lay.plotW;
    const step = Math.max(1, Math.min(def.totalSteps, Math.round(1 + frac * (def.totalSteps - 1))));
    if (step !== this.hoverStep) {
      this.hoverStep = step;
      this._updateHoverReadout(step);
      this._drawCanvas();
    }
  }

  _updateHoverReadout(step) {
    const def = CASE_DEFS[this.activeCase];
    const sealed = this.rt.sealed[this.activeCase];
    const live = this.results[this.activeCase];
    const box = this.dom.hoverReadout;
    clearNode(box);
    box.classList.remove('hidden');

    if (step <= def.cutoffStep) {
      const obs = def.observed[step - 1];
      box.appendChild(el('span', '', `Q${step} · OBSERVED`));
      box.appendChild(el('strong', '', `${obs[1].toFixed(2)}`));
      if (obs.length > 2) box.appendChild(el('span', '', `(${obs[2] >= 0 ? '+' : ''}${obs[2]}% YoY)`));
    } else {
      const idx = step - def.cutoffStep - 1;
      const sPt = sealed.forecast[idx];
      const lPt = live.forecast[idx];
      if (!sPt || !lPt) return;
      const diff = lPt.index - sPt.index;
      box.appendChild(el('span', '', `Q${step}`));
      if (this.showActuals && def.reveal && def.reveal.actuals[idx]) {
        const aVal = def.reveal.actuals[idx][1];
        const errPct = ((sPt.index - aVal) / aVal) * 100;
        box.appendChild(el('strong', '', `Actual ${aVal.toFixed(1)}`));
        box.appendChild(el('span', '', `Blind ${sPt.index.toFixed(1)} (${errPct >= 0 ? '+' : ''}${errPct.toFixed(1)}%)`));
      } else {
        box.appendChild(el('span', '', `Sealed ${sPt.index.toFixed(1)}`));
      }
      if (Math.abs(diff) > 0.05 || !this.showActuals) {
        box.appendChild(el('strong', '', `Live ${lPt.index.toFixed(1)}`));
      }
      if (lPt.yoyPct !== undefined) {
        box.appendChild(el('span', '', `YoY ${lPt.yoyPct >= 0 ? '+' : ''}${lPt.yoyPct}%`));
      }
    }
  }

  _drawCanvas() {
    const canvas = this.dom.canvas;
    const wrap = this.dom.canvasWrap;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (w < 40 || h < 40) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const def = CASE_DEFS[this.activeCase];
    const sealed = this.rt.sealed[this.activeCase];
    const live = this.results[this.activeCase];
    const analog = this.analogs[this.activeCase];
    const lay = this._getLayout(w, h);

    // Compute stable Y-range across Observed + Sealed + Live (+ Analog if ON)
    let yMin = Infinity;
    let yMax = -Infinity;
    const consider = (v) => {
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    };
    for (const r of def.observed) consider(r[1]);
    for (const p of sealed.forecast) consider(p.index);
    for (const p of live.forecast) consider(p.index);
    if (this.showActuals && def.reveal) {
      for (const a of def.reveal.actuals) consider(a[1]);
    }
    if (this.showAnalog && analog) {
      for (const p of analog.points) consider(p.index);
    }
    const span = Math.max(20, yMax - yMin);
    yMin = Math.max(0, Math.floor((yMin - span * 0.14) / 10) * 10);
    yMax = Math.ceil((yMax + span * 0.14) / 10) * 10;

    const xOf = (step) => lay.padL + ((step - 1) / (def.totalSteps - 1)) * lay.plotW;
    const yOf = (val) => lay.padT + (1 - (val - yMin) / Math.max(1, yMax - yMin)) * lay.plotH;
    const cutX = xOf(def.cutoffStep);

    // 1. Subtle background split (Observed vs Blind Projection)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.fillRect(lay.padL, lay.padT, cutX - lay.padL, lay.plotH);

    // 2. Highlighted Phase Band (when hovering/clicking bottom Regime Strip)
    if (this.activePhaseIdx >= 0 && def.phases[this.activePhaseIdx]) {
      const ph = def.phases[this.activePhaseIdx];
      const twin = def.twins.find((t) => t.id === ph.twinId);
      const px0 = xOf(ph.start);
      const px1 = xOf(ph.end);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.11)';
      ctx.fillRect(px0, lay.padT, Math.max(8, px1 - px0), lay.plotH);
      ctx.strokeStyle = twin ? twin.color : '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px0, lay.padT);
      ctx.lineTo(px1, lay.padT);
      ctx.stroke();
    }

    // 3. Horizontal Gridlines & Y-Axis Ticks
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const yTicks = 5;
    for (let i = 0; i <= yTicks; i++) {
      const val = yMin + (i / yTicks) * (yMax - yMin);
      const y = yOf(val);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lay.padL, y);
      ctx.lineTo(lay.padL + lay.plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.fillText(Math.round(val).toString(), lay.padL - 7, y);
    }

    // Baseline 100 reference line
    if (100 >= yMin && 100 <= yMax) {
      const y100 = yOf(100);
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(lay.padL, y100);
      ctx.lineTo(lay.padL + lay.plotW, y100);
      ctx.stroke();
      ctx.restore();
    }

    // 4. X-Axis Ticks
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const stepStride = def.totalSteps >= 36 ? 4 : 3;
    for (let s = 1; s <= def.totalSteps; s += stepStride) {
      const x = xOf(s);
      ctx.fillStyle = '#64748b';
      ctx.fillText(`Q${s}`, x, lay.padT + lay.plotH + 8);
    }
    ctx.fillText(`Q${def.totalSteps}`, xOf(def.totalSteps), lay.padT + lay.plotH + 8);

    // 5. Vertical BLIND CUTOFF Divider
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(cutX, lay.padT);
    ctx.lineTo(cutX, lay.padT + lay.plotH);
    ctx.stroke();
    ctx.restore();

    ctx.font = 'bold 9.5px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('OBSERVED', cutX - 7, lay.padT + 5);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`BLIND PROJECTION (Q${def.cutoffStep + 1}→Q${def.totalSteps})`, cutX + 7, lay.padT + 5);

    // 6. Optional Historical Analog Curve (Real open-data benchmark)
    if (this.showAnalog && analog && analog.points.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.78)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      analog.points.forEach((pt, idx) => {
        const px = xOf(pt.step);
        const py = yOf(pt.index);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 7. Counterfactual Shaded Delta Ribbon (between Frozen Sealed Call & Live Counterfactual)
    const lastObs = def.observed[def.observed.length - 1];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xOf(lastObs[0]), yOf(lastObs[1]));
    for (const p of live.forecast) ctx.lineTo(xOf(p.step), yOf(p.index));
    for (let i = sealed.forecast.length - 1; i >= 0; i--) {
      const p = sealed.forecast[i];
      ctx.lineTo(xOf(p.step), yOf(p.index));
    }
    ctx.closePath();
    const avgDiff = live.summary.endVal - sealed.summary.endVal;
    ctx.fillStyle = avgDiff >= 0 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(244, 63, 94, 0.14)';
    ctx.fill();
    ctx.restore();

    // 8 & 9. Live Counterfactual (Cyan) & Frozen Sealed Blind Call (Amber Dashed)
    // Draw cyan first so when Live === Sealed, amber dashes remain crisply visible over the cyan glow.
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.8;
    ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(xOf(lastObs[0]), yOf(lastObs[1]));
    for (const p of live.forecast) ctx.lineTo(xOf(p.step), yOf(p.index));
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.1;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(xOf(lastObs[0]), yOf(lastObs[1]));
    for (const p of sealed.forecast) ctx.lineTo(xOf(p.step), yOf(p.index));
    ctx.stroke();
    ctx.restore();

    // 9b. Held-Out Actuals Curve (Emerald solid + crisp ring dots when Reveal Actuals is ON)
    if (this.showActuals && def.reveal && def.reveal.actuals.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = 'rgba(52, 211, 153, 0.45)';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(xOf(lastObs[0]), yOf(lastObs[1]));
      for (const a of def.reveal.actuals) ctx.lineTo(xOf(a[0]), yOf(a[1]));
      ctx.stroke();
      ctx.shadowBlur = 0;
      for (const a of def.reveal.actuals) {
        ctx.fillStyle = '#060b14';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(xOf(a[0]), yOf(a[1]), 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 10. Observed Input Curve (Crisp Solid White + dots)
    ctx.save();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    def.observed.forEach(([s, v], idx) => {
      const px = xOf(s);
      const py = yOf(v);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    for (const [s, v] of def.observed) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(xOf(s), yOf(v), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 11. Key Point Markers (Sealed Trough + Live Trough + Live Endpoint — collision-aware)
    const drawPin = (step, val, color, label, preferAbove) => {
      const px = xOf(step);
      const py = yOf(val);
      ctx.save();
      ctx.fillStyle = color;
      ctx.strokeStyle = '#060b14';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 10px ui-monospace, Menlo, Consolas, monospace';
      const tw = ctx.measureText(label).width;
      const boxW = tw + 10;
      const boxH = 17;
      let bx = px - boxW / 2;
      bx = Math.max(lay.padL + 4, Math.min(lay.padL + lay.plotW - boxW - 4, bx));
      let by = preferAbove ? py - boxH - 8 : py + 9;
      if (by < lay.padT + 18) by = py + 9;
      if (by + boxH > lay.padT + lay.plotH - 2) by = py - boxH - 8;

      ctx.fillStyle = 'rgba(6, 11, 21, 0.90)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 0.5);
      ctx.restore();
    };

    const sealS = sealed.summary;
    const liveS = live.summary;
    const diverged = Math.abs(liveS.troughVal - sealS.troughVal) > 1.2 || liveS.troughStep !== sealS.troughStep;
    const liveIsHigher = liveS.troughVal >= sealS.troughVal;
    drawPin(sealS.troughStep, sealS.troughVal, '#fbbf24', `Blind ${sealS.troughVal.toFixed(1)} (Q${sealS.troughStep})`, diverged ? !liveIsHigher : false);
    if (diverged) {
      drawPin(liveS.troughStep, liveS.troughVal, '#38bdf8', `Live ${liveS.troughVal.toFixed(1)} (Q${liveS.troughStep})`, liveIsHigher);
    }
    if (this.showActuals && def.reveal && def.reveal.actuals.length > 0) {
      const lastAct = def.reveal.actuals[def.reveal.actuals.length - 1];
      const actHigherThanEnd = lastAct[1] >= liveS.endVal;
      drawPin(lastAct[0], lastAct[1], '#34d399', `Actual ${lastAct[1].toFixed(1)}`, actHigherThanEnd);
      if (liveS.endStep - liveS.troughStep >= 3 && Math.abs(lastAct[1] - liveS.endVal) > 6) {
        const endPrefix = diverged ? 'Live' : 'Blind';
        drawPin(liveS.endStep, liveS.endVal, '#38bdf8', `${endPrefix} ${liveS.endVal.toFixed(1)}`, !actHigherThanEnd);
      }
    } else if (liveS.endStep - liveS.troughStep >= 3) {
      drawPin(liveS.endStep, liveS.endVal, '#38bdf8', `End ${liveS.endVal.toFixed(1)}`, true);
    }

    // 12. Interactive Hover Crosshair
    if (this.hoverStep !== null) {
      const hx = xOf(this.hoverStep);
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, lay.padT);
      ctx.lineTo(hx, lay.padT + lay.plotH);
      ctx.stroke();
      ctx.restore();
    }
  }
}

async function boot() {
  const runtime = await ColdTestRuntime.load();
  new ColdTestApp(runtime);
}

boot().catch((err) => {
  console.error('ColdTestApp boot error:', err);
});
