/*
 * Copyright 2016 Google Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  BlobReader,
  BlobWriter,
  Data64URIReader,
  TextReader,
  ZipWriter,
} from '@zip-js/zip-js/lib/zip-core-custom.js';

import {Util} from './util';
import {
  OXIPNG_VERSION,
  OXIPNG_WASM_URL,
} from 'virtual:oxipng-config';


let oxipngWasmModule = null;
let oxipngWasmPromise = null;
let oxipngWasmState = 'idle';
const oxipngWasmListeners = new Set();
const OXIPNG_TITLE = `oxipng v${OXIPNG_VERSION}`;
const OXIPNG_LOADING_TITLE = `Downloading ${OXIPNG_TITLE}`;


function setOxipngWasmState_(state) {
  oxipngWasmState = state;
  oxipngWasmListeners.forEach(listener => listener(state));
}


function subscribeOxipngWasm_(listener) {
  oxipngWasmListeners.add(listener);
  listener(oxipngWasmState);
  return () => oxipngWasmListeners.delete(listener);
}


function getOxipngWasmState_() {
  return oxipngWasmState;
}


export const Zip = {
  createDownloadifyZipButton(element, options) {
    return new DownloadZipButton(element, options);
  },
  createOptimizedDownloadifyZipButton(element) {
    return new OptimizedDownloadZipButton(element);
  }
};


class DownloadZipButton {
  constructor(element, options) {
    this.fileSpecs_ = [];
    this.el_ = element;
    this.el_.addEventListener('click', () => this.generateAndDownloadZipFile_());
    this.updateUI_();
  }

  setZipFilename(zipFilename) {
    this.zipFilename_ = zipFilename;
  }

  clear() {
    this.fileSpecs_ = [];
    this.updateUI_();
  }

  add(spec) {
    this.fileSpecs_.push(spec);
    this.updateUI_();
  }

  updateUI_() {
    if (this.fileSpecs_.length && !this.isGenerating_) {
      this.el_.removeAttribute('disabled');
    } else {
      this.el_.setAttribute('disabled', 'disabled');
    }
  }

  async generateAndDownloadZipFile_() {
    let filename = this.zipFilename_ || 'output.zip';
    if (!this.fileSpecs_.length) {
      return;
    }

    this.isGenerating_ = true;
    this.updateUI_();

    try {
      const zip = new ZipWriter(new BlobWriter('application/zip'));
      for (const fileSpec of this.fileSpecs_) {
        const reader = fileSpec.canvas
            ? new Data64URIReader(fileSpec.canvas.toDataURL())
            : new TextReader(fileSpec.textData);
        await zip.add(fileSpec.name, reader);
      }
      const blob = await zip.close();
      Util.downloadFile(blob, filename);
    } catch (error) {
      console.error(error);
    } finally {
      this.isGenerating_ = false;
      this.updateUI_();
    }
  }
}


class OptimizedDownloadZipButton {
  constructor(element) {
    this.fileSpecs_ = [];
    this.el_ = element;
    this.isSupported_ =
        typeof WebAssembly !== 'undefined'
        && typeof WebAssembly.compile === 'function'
        && typeof Worker === 'function';
    this.statusEl_ = document.querySelector('#optimized-download-status');
    this.progressEl_ = document.querySelector('#optimized-download-progress');
    this.progressTitleEl_ =
        document.querySelector('#optimized-download-progress-title');
    this.progressRingEl_ =
        document.querySelector('#optimized-download-ring');
    this.iconRowsEl_ =
        document.querySelector('#optimized-download-icon-rows');
    this.statusTitleEl_ =
        document.querySelector('#optimized-download-title');
    this.summaryEl_ =
        document.querySelector('#optimized-download-summary');
    this.inputSizeEl_ =
        document.querySelector('#optimized-download-input-size');
    this.outputSizeEl_ =
        document.querySelector('#optimized-download-output-size');
    this.savedSizeEl_ =
        document.querySelector('#optimized-download-saved-size');
    this.savedSummaryEl_ =
        document.querySelector('.optimized-download-saved-summary');
    this.estimateEl_ =
        document.querySelector('#optimized-download-estimate');
    this.confirmationEl_ =
        document.querySelector('#optimized-download-confirmation');
    this.confirmationTextEl_ =
        document.querySelector('#optimized-download-confirmation-text');
    this.confirmButtonEl_ =
        document.querySelector('#optimized-download-confirm');
    this.cancelConfirmationButtonEl_ =
        document.querySelector('#optimized-download-confirm-cancel');
    this.progressContainerEl_ =
        document.querySelector('.optimized-download-progress');
    this.statusRows_ = new Map();
    this.completedSamples_ = [];
    this.completedNames_ = new Set();
    this.profile_ = loadEstimateProfile_();
    this.currentPreparedInputs_ = [];
    this.estimateBaseRemainingMs_ = null;
    this.estimateBaseElapsedMs_ = 0;
    this.estimatedTotalMs_ = null;
    this.runStartedAt_ = null;
    this.profile_ = loadEstimateProfile_();
    this.closeButtonEl_ =
        document.querySelector('#optimized-download-status-close');
    this.abortController_ = null;
    this.abortWorkers_ = [];
    this.stopwatch_ = null;
    this.processedCount_ = 0;
    this.totalCount_ = 0;

    this.el_.addEventListener(
        'click', () => this.generateAndDownloadZipFile_());
    this.progressRingEl_?.addEventListener('click', () => {
      if (this.progressRingEl_.dataset.ready === 'true'
          && this.pendingZipBlob_) {
        Util.downloadFile(
            this.pendingZipBlob_,
            this.pendingZipFilename_);
      }
    });
    this.confirmButtonEl_?.addEventListener('click', () => {
      if (this.pendingZipBlob_) {
        Util.downloadFile(
            this.pendingZipBlob_,
            this.pendingZipFilename_);
        if (this.statusTitleEl_) {
          this.statusTitleEl_.textContent = OXIPNG_TITLE;
        }
        if (this.confirmationEl_) {
          this.confirmationEl_.hidden = true;
        }
        if (this.confirmationEl_) {
          this.confirmationEl_.hidden = true;
        }
      }
    });
    this.cancelConfirmationButtonEl_?.addEventListener('click', () => {
      if (this.statusEl_) {
        this.statusEl_.hidden = true;
      }
      this.pendingZipBlob_ = null;
      this.pendingZipFilename_ = null;
    });
    this.closeButtonEl_?.addEventListener('click', () => {
      this.abortRun_();
    });
    if (!this.isSupported_) {
      this.el_.classList.add('unsupported');
      this.el_.setAttribute(
          'title',
          'oxipng requires WebAssembly support');
    } else {
      this.unsubscribeOxipngWasm_ =
          subscribeOxipngWasm_(state => this.updateWasmLoadState_(state));
      const preload = () => {
        loadOxipngWasm_().catch(() => {});
      };
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(preload, {timeout: 1500});
      } else {
        window.setTimeout(preload, 100);
      }
    }
    this.updateUI_();
  }

  updateWasmLoadState_(state) {
    const tooltip = this.el_.querySelector('.tooltip');
    this.el_.classList.remove(
        'is-loading',
        'is-loading-error');
    this.el_.removeAttribute('aria-busy');
    if (state === 'loading') {
      this.el_.classList.add('is-loading');
      this.el_.setAttribute('aria-busy', 'true');
      this.el_.setAttribute(
          'title',
          OXIPNG_LOADING_TITLE);
      this.el_.setAttribute(
          'aria-label',
          OXIPNG_LOADING_TITLE);
      if (tooltip) tooltip.textContent =
          OXIPNG_LOADING_TITLE;
      if (this.progressTitleEl_
          && this.statusEl_
          && !this.statusEl_.hidden) {
        this.progressTitleEl_.textContent =
            OXIPNG_LOADING_TITLE;
      }
    } else if (state === 'ready') {
      this.el_.setAttribute(
          'title',
          `${OXIPNG_TITLE} ready`);
      this.el_.setAttribute(
          'aria-label',
          'Download optimized ZIP');
      if (tooltip) tooltip.textContent =
          'Download optimized ZIP';
      if (this.progressTitleEl_
          && this.statusEl_
          && !this.statusEl_.hidden
          && this.progressTitleEl_.textContent
              === OXIPNG_LOADING_TITLE) {
        this.progressTitleEl_.textContent = 'Preparing';
      }
    } else if (state === 'error') {
      this.el_.classList.add('is-loading-error');
      this.el_.setAttribute(
          'title',
          'oxipng download failed; retry');
      this.el_.setAttribute(
          'aria-label',
          'Retry oxipng download');
      if (tooltip) tooltip.textContent =
          'Retry oxipng download';
      if (this.progressTitleEl_
          && this.statusEl_
          && !this.statusEl_.hidden) {
        this.progressTitleEl_.textContent =
            'oxipng download failed';
      }
    } else {
      this.el_.setAttribute(
          'title',
          'Download optimized ZIP');
      this.el_.setAttribute(
          'aria-label',
          'Download optimized ZIP');
      if (tooltip) tooltip.textContent =
          'Download optimized ZIP';
    }
  }

  setZipFilename(zipFilename) {
    this.zipFilename_ = zipFilename;
  }

  clear() {
    this.fileSpecs_ = [];
    this.updateUI_();
  }

  add(spec) {
    this.fileSpecs_.push(spec);
    this.updateUI_();
  }

  updateUI_() {
    if (this.isSupported_
        && this.fileSpecs_.length
        && !this.isGenerating_) {
      this.el_.removeAttribute('disabled');
    } else {
      this.el_.setAttribute('disabled', 'disabled');
    }
  }

  abortRun_() {
    if (this.stopwatch_) {
      window.clearInterval(this.stopwatch_);
      this.stopwatch_ = null;
    }
    if (this.abortController_) {
      this.abortController_.abort();
    }
    this.abortWorkers_.forEach(worker => worker.terminate());
    this.abortWorkers_ = [];
    this.isGenerating_ = false;
    this.pendingZipBlob_ = null;
    this.pendingZipFilename_ = null;
    if (this.statusEl_) {
      this.statusEl_.hidden = true;
    }
    this.updateUI_();
  }

  setOptimizingPhase_() {
    if (this.statusTitleEl_) {
      this.statusTitleEl_.textContent = OXIPNG_TITLE;
    }
    if (this.progressTitleEl_) {
      this.progressTitleEl_.textContent = 'Optimizing';
    }
  }

  showStatus_(fileSpecs) {
    if (this.statusEl_) {
      this.statusEl_.hidden = false;
    }
    this.completedSamples_ = [];
    this.completedNames_ = new Set();
    this.processedCount_ = 0;
    this.totalCount_ = fileSpecs.length;
    this.estimateBaseRemainingMs_ = null;
    this.estimateBaseElapsedMs_ = 0;
    this.estimatedTotalMs_ = null;
    if (this.confirmationEl_) {
      this.confirmationEl_.hidden = true;
    }
    if (this.progressContainerEl_) {
      this.progressContainerEl_.hidden = false;
    }
    if (this.iconRowsEl_) {
      this.iconRowsEl_.hidden = false;
    }
    if (this.statusTitleEl_) {
      this.statusTitleEl_.textContent = OXIPNG_TITLE;
    }
    if (this.summaryEl_) {
      this.summaryEl_.hidden = false;
    }
    if (this.progressTitleEl_) {
      const wasmState = getOxipngWasmState_();
      this.progressTitleEl_.textContent =
          wasmState === 'loading'
            ? OXIPNG_LOADING_TITLE
            : wasmState === 'error'
              ? 'oxipng download failed'
              : 'Preparing';
    }
    if (this.progressRingEl_) {
      this.progressRingEl_.style.setProperty('--progress', '0%');
      this.progressRingEl_.setAttribute('aria-valuenow', '0');
      this.progressRingEl_.classList.remove('is-ready');
      this.progressRingEl_.classList.add('is-estimating');
      this.progressRingEl_.setAttribute(
          'aria-valuemax',
          String(fileSpecs.length));
      this.progressRingEl_.dataset.ready = 'false';
      this.progressRingEl_.setAttribute('disabled', 'disabled');
      const ringText = this.progressRingEl_.querySelector('span');
      if (ringText) {
        ringText.textContent = `0/${fileSpecs.length}`;
      }
    }
    if (this.progressEl_) {
      this.progressEl_.textContent = `0/${fileSpecs.length}`;
    }
    if (this.inputSizeEl_) {
      this.inputSizeEl_.textContent = '--';
    }
    if (this.outputSizeEl_) {
      this.outputSizeEl_.textContent = '--';
    }
    if (this.savedSizeEl_) {
      this.savedSizeEl_.textContent = '--';
    }
    if (this.savedSummaryEl_) {
      this.savedSummaryEl_.classList.remove(
          'optimized-download-saved');
    }
    if (this.estimateEl_) {
      this.estimateEl_.textContent = '0.0 s / --';
    }
    if (this.iconRowsEl_) {
      this.iconRowsEl_.replaceChildren();
      this.statusRows_.clear();
      fileSpecs.forEach(fileSpec => {
        const densityMatch = fileSpec.name.match(/mipmap-([^/]+)/);
        const label = densityMatch ? densityMatch[1] : fileSpec.name;
        const row = document.createElement('div');
        row.className = 'optimized-download-icon-row';
        row.dataset.status = 'waiting';

        const name = document.createElement('strong');
        name.textContent = label;
        const detail = document.createElement('span');
        detail.className = 'optimized-download-icon-row-detail';
        detail.textContent = 'Waiting';
        row.append(name, detail);
        this.iconRowsEl_.append(row);
        this.statusRows_.set(fileSpec.name, row);
      });
    }
  }

  setStatusProgress_(processed, total) {
    this.processedCount_ = processed;
    this.totalCount_ = total;
    if (this.progressEl_) {
      this.progressEl_.textContent = `${processed}/${total}`;
    }
    if (this.progressRingEl_) {
      this.progressRingEl_.setAttribute('aria-valuenow', String(processed));
    }
    if (this.progressTitleEl_) {
      this.progressTitleEl_.textContent =
          processed === 0
            ? 'Preparing'
            : processed === total
              ? 'Complete'
              : 'Optimizing';
    }
  }

  updateTimeEstimate_(elapsedNowMs, processed, total) {
    if (processed === total) {
      this.estimateBaseRemainingMs_ = 0;
      this.estimateBaseElapsedMs_ = elapsedNowMs;
      this.estimatedTotalMs_ =
          this.estimatedTotalMs_ || elapsedNowMs;
      if (this.progressRingEl_) {
        this.progressRingEl_.classList.remove('is-estimating');
        this.progressRingEl_.style.setProperty('--progress', '100%');
      }
      if (this.estimateEl_) {
        this.estimateEl_.textContent =
            formatTickerTime_(elapsedNowMs);
      }
      return;
    }

    const areaModel = fitAreaDurationModel_(
        this.completedSamples_.map(sample => ({
          areaScale: sample.areaScale,
          timeMs: sample.timeMs,
        })));
    const remainingInputs = this.currentPreparedInputs_.filter(
        prepared => !this.completedNames_.has(prepared.fileSpec.name));
    const predictedRemainingDurations = remainingInputs.map(prepared => {
      const areaScale = densityAreaScale_(prepared.fileSpec.name);
      return areaModel.predict(areaScale);
    });
    const completedDurations =
        this.completedSamples_.map(sample => sample.timeMs);
    const predictedWorkerMax = Math.max(
        ...completedDurations,
        ...predictedRemainingDurations,
        1);
    const overheads = this.completedSamples_.map(sample =>
        Math.max(
            0,
            sample.wallCompletionMs - sample.timeMs));
    const historicalOverheads =
        this.profile_?.overheads || [];
    const allOverheads =
        overheads.concat(historicalOverheads);
    const overheadMs = allOverheads.length
        ? median_(allOverheads)
        : 0;
    const predictedTotalMs =
        overheadMs + predictedWorkerMax;
    let remainingMs =
        Math.max(0, predictedTotalMs - elapsedNowMs);

    this.estimateBaseRemainingMs_ = remainingMs;
    this.estimateBaseElapsedMs_ = elapsedNowMs;
    this.estimatedTotalMs_ =
        elapsedNowMs + remainingMs;
    if (this.progressRingEl_) {
      this.progressRingEl_.classList.remove('is-estimating');
    }
    this.tickTimeEstimate_(elapsedNowMs);
  }

  tickTimeEstimate_(elapsedNowMs) {
    if (this.estimateBaseRemainingMs_ === null) {
      if (this.estimateEl_) {
        this.estimateEl_.textContent =
            `${formatTickerTime_(elapsedNowMs)} / --`;
      }
      return;
    }
    const elapsedSinceEstimate =
        elapsedNowMs - this.estimateBaseElapsedMs_;
    const remainingMs = Math.max(
        0,
        this.estimateBaseRemainingMs_ - elapsedSinceEstimate);
    if (this.estimateEl_) {
      const estimatedTotalMs = elapsedNowMs + remainingMs;
      if (elapsedNowMs >= estimatedTotalMs) {
        this.estimateEl_.textContent =
            `${formatTickerTime_(elapsedNowMs)} / --`;
      } else {
        this.estimateEl_.textContent =
            `${formatTickerTime_(elapsedNowMs)} / `
            + formatTickerTime_(estimatedTotalMs);
      }
    }
    if (this.progressRingEl_
        && this.progressRingEl_.dataset.ready !== 'true'
        && this.estimatedTotalMs_) {
      const percent = Math.min(
          99,
          elapsedNowMs / this.estimatedTotalMs_ * 100);
      this.progressRingEl_.style.setProperty(
          '--progress',
          `${percent}%`);
    }
  }

  updateStatusRow_(fileName, status, detail) {
    const row = this.statusRows_.get(fileName);
    if (!row) {
      return;
    }
    row.dataset.status = status;
    const detailEl = row.querySelector(
        '.optimized-download-icon-row-detail');
    if (detailEl) {
      if (status === 'processing') {
        row.setAttribute('aria-busy', 'true');
        const spinner = document.createElement('span');
        spinner.className = 'optimized-download-row-spinner';
        spinner.setAttribute('aria-label', 'Processing');
        detailEl.replaceChildren(spinner);
        return;
      }
      row.removeAttribute('aria-busy');
      const match = detail.match(/^(.+?)\s*→\s*(.+?)\s*·\s*(.+)$/);
      if (!match) {
        detailEl.textContent = detail;
        return;
      }
      const input = document.createElement('span');
      input.className = 'optimized-download-detail-input';
      input.textContent = match[1];
      const arrow = document.createElement('span');
      arrow.className = 'optimized-download-detail-arrow';
      arrow.textContent = '→';
      const output = document.createElement('span');
      output.className = 'optimized-download-detail-output';
      output.textContent = match[2];
      const bullet = document.createElement('span');
      bullet.className = 'optimized-download-detail-bullet';
      bullet.textContent = '·';
      const percent = document.createElement('span');
      percent.className = 'optimized-download-detail-percent';
      percent.textContent = match[3];
      detailEl.replaceChildren(input, arrow, output, bullet, percent);
    }
  }

  showStatusSummary_(inputSize, outputSize) {
    const savedBytes = inputSize - outputSize;
    if (this.statusTitleEl_) {
      this.statusTitleEl_.textContent = OXIPNG_TITLE;
    }
    if (this.summaryEl_) {
      this.summaryEl_.hidden = false;
    }
    if (this.inputSizeEl_) {
      this.inputSizeEl_.textContent = formatBytes_(inputSize);
    }
    if (this.outputSizeEl_) {
      this.outputSizeEl_.textContent = formatBytes_(outputSize);
    }
    if (this.savedSizeEl_) {
      const savedPercent = inputSize
          ? savedBytes / inputSize * 100
          : 0;
      this.savedSizeEl_.textContent =
          `${formatBytes_(savedBytes)} · ${savedPercent.toFixed(1)}%`;
    }
  }

  showDownloadConfirmation_(filename, zipBlob, actualTotalMs) {
    this.pendingZipBlob_ = zipBlob;
    this.pendingZipFilename_ = filename;
    if (this.statusTitleEl_) {
      this.statusTitleEl_.textContent = OXIPNG_TITLE;
    }
    if (this.confirmationEl_) {
      this.confirmationEl_.hidden = true;
    }
    if (this.progressContainerEl_) {
      this.progressContainerEl_.hidden = false;
    }
    if (this.progressRingEl_) {
      this.progressRingEl_.dataset.ready = 'true';
      this.progressRingEl_.classList.remove('is-estimating');
      this.progressRingEl_.classList.add('is-ready');
      this.progressRingEl_.removeAttribute('disabled');
      this.progressRingEl_.style.setProperty('--progress', '100%');
      this.progressRingEl_.setAttribute('aria-label',
          `Download ${filename}`);
    }
    if (this.progressTitleEl_) {
      this.progressTitleEl_.textContent =
          'Download ready';
    }
    if (this.estimateEl_) {
      this.estimateEl_.textContent =
          formatTickerTime_(actualTotalMs);
    }
  }

  showStatusError_(message) {
    if (this.statusTitleEl_) {
      this.statusTitleEl_.textContent = OXIPNG_TITLE;
    }
    if (this.progressTitleEl_) {
      this.progressTitleEl_.textContent = message;
    }
  }

  recordEstimateRun_() {
    const overheads = this.completedSamples_.map(sample =>
        Math.max(
            0,
            sample.wallCompletionMs - sample.timeMs));
    const profile = loadEstimateProfile_();
    profile.overheads = [
      ...overheads,
      ...(profile.overheads || []),
    ].slice(0, 60);
    try {
      localStorage.setItem(
          ESTIMATE_PROFILE_KEY,
          JSON.stringify(profile));
      this.profile_ = profile;
    } catch {}
  }

  async generateAndDownloadZipFile_() {
    if (!this.fileSpecs_.length || this.isGenerating_) {
      return;
    }
    const startedAt = performance.now();
    this.runStartedAt_ = startedAt;
    const abortController = new AbortController();
    this.abortController_ = abortController;
    this.abortWorkers_ = [];
    let worker = null;
    const totalFiles = this.fileSpecs_.filter(spec => spec.canvas).length;
    let processedFiles = 0;
    let succeededFiles = 0;
    let failedFiles = 0;
    let notOptimizedFiles = 0;
    let totalInputSize = 0;
    let totalOutputSize = 0;
    const filename = this.zipFilename_ || 'output.zip';

    this.isGenerating_ = true;
    this.updateUI_();
    this.showStatus_(this.fileSpecs_.filter(spec => spec.canvas));
    this.setStatusProgress_(0, totalFiles);
    this.stopwatch_ = window.setInterval(() => {
      this.tickTimeEstimate_(performance.now() - startedAt);
    }, 100);

    try {
      const canvasSpecs = this.fileSpecs_.filter(spec => spec.canvas);
      const preparedInputs = await Promise.all(
          canvasSpecs.map(async fileSpec => {
            const inputBlob = await canvasToBlob(fileSpec.canvas);
            const inputBytes =
                new Uint8Array(await inputBlob.arrayBuffer());
            return {fileSpec, inputBlob, inputBytes};
          }));
      throwIfAborted_(abortController.signal);
      this.currentPreparedInputs_ = preparedInputs;
      const preparedInputSize = preparedInputs.reduce(
          (total, prepared) =>
              total + prepared.inputBytes.byteLength,
          0);
      if (this.inputSizeEl_) {
        this.inputSizeEl_.textContent =
            formatBytes_(preparedInputSize);
      }

      const wasmModule = await loadOxipngWasm_(abortController.signal);
      throwIfAborted_(abortController.signal);
      const workers = preparedInputs.map(() => new Worker(
          new URL('./oxipng-worker.js', import.meta.url),
          {type: 'module'}));
      worker = workers;
      this.abortWorkers_ = workers;
      await Promise.all(workers.map(
          currentWorker => initWorker_(
              currentWorker, wasmModule, abortController.signal)));
      throwIfAborted_(abortController.signal);
      this.setOptimizingPhase_();

      const results = await Promise.all(preparedInputs.map(
          async (prepared, index) => {
            const inputSize = prepared.inputBytes.byteLength;
            totalInputSize += inputSize;
            let optimizationDurationMs = 0;
            this.updateStatusRow_(
                prepared.fileSpec.name,
                'processing',
                'Optimizing');
            try {
              const optimization =
                  await optimizeInWorker_(
                      workers[index],
                      prepared.inputBytes,
                      abortController.signal);
              throwIfAborted_(abortController.signal);
              optimizationDurationMs = optimization.durationMs;
              const optimizedBytes = optimization.bytes;
              const savings = inputSize - optimizedBytes.byteLength;
              const percent = inputSize
                  ? savings / inputSize * 100
                  : 0;
              totalOutputSize += optimizedBytes.byteLength;
              succeededFiles++;

              if (savings > 0) {
                if (this.savedSummaryEl_) {
                  this.savedSummaryEl_.classList.add(
                      'optimized-download-saved');
                }
                this.updateStatusRow_(
                    prepared.fileSpec.name,
                    'done',
                    `${formatBytes_(inputSize)} → `
                    + `${formatBytes_(optimizedBytes.byteLength)} `
                    + `· ${percent.toFixed(1)}%`);
              } else if (savings < 0) {
                this.updateStatusRow_(
                    prepared.fileSpec.name,
                    'error',
                    `${formatBytes_(inputSize)} → `
                    + `${formatBytes_(optimizedBytes.byteLength)} `
                    + `· larger`);
              } else {
                notOptimizedFiles++;
                this.updateStatusRow_(
                    prepared.fileSpec.name,
                    'unchanged',
                    `${formatBytes_(inputSize)} · unchanged`);
              }
              return {
                fileSpec: prepared.fileSpec,
                blob: new Blob([optimizedBytes], {type: 'image/png'}),
              };
            } catch (error) {
              if (abortController.signal.aborted) {
                throw createAbortError_();
              }
              failedFiles++;
              totalOutputSize += inputSize;
              this.updateStatusRow_(
                  prepared.fileSpec.name,
                  'error',
                  'Failed · kept original');
              return {
                fileSpec: prepared.fileSpec,
                blob: prepared.inputBlob,
              };
            } finally {
              if (abortController.signal.aborted) {
                return;
              }
              processedFiles++;
              this.completedNames_.add(prepared.fileSpec.name);
              this.completedSamples_.push({
                fileName: prepared.fileSpec.name,
                timeMs: optimizationDurationMs,
                wallCompletionMs: performance.now() - startedAt,
                inputBytes: inputSize,
                areaScale: densityAreaScale_(prepared.fileSpec.name),
              });
              this.setStatusProgress_(processedFiles, totalFiles);
              this.updateTimeEstimate_(
                  performance.now() - startedAt,
                  processedFiles,
                  totalFiles);
            }
          }));

      const outputByName = new Map(
          results.map(result => [result.fileSpec.name, result.blob]));
      const zip = new ZipWriter(new BlobWriter('application/zip'));
      for (const fileSpec of this.fileSpecs_) {
        if (fileSpec.canvas) {
          await zip.add(
              fileSpec.name,
              new BlobReader(outputByName.get(fileSpec.name)));
        } else {
          await zip.add(fileSpec.name, new TextReader(fileSpec.textData));
        }
      }

      const zipBlob = await zip.close();
      this.pendingZipBlob_ = zipBlob;
      this.pendingZipFilename_ = filename;

      this.recordEstimateRun_();
      const savedBytes = totalInputSize - totalOutputSize;
      const savedPercent = totalInputSize
          ? savedBytes / totalInputSize * 100
          : 0;
      this.showStatusSummary_(totalInputSize, totalOutputSize);
      const elapsedMs = performance.now() - startedAt;
      this.showDownloadConfirmation_(
          filename,
          zipBlob,
          elapsedMs);
      this.setStatusProgress_(totalFiles, totalFiles);
      if (failedFiles > 0 || notOptimizedFiles === totalFiles) {
        if (this.progressTitleEl_) {
          this.progressTitleEl_.textContent =
              failedFiles
                ? `${failedFiles} failed`
                : 'No further savings';
        }
      } else if (succeededFiles === totalFiles) {
        if (this.progressTitleEl_) {
          this.progressTitleEl_.textContent = 'Download ready';
        }
      }
    } catch (error) {
      if (abortController.signal.aborted) {
        return;
      }
      console.error(error);
      this.showStatusError_(error instanceof Error
          ? error.message
          : String(error));
    } finally {
      if (this.stopwatch_) {
        window.clearInterval(this.stopwatch_);
        this.stopwatch_ = null;
      }
      if (Array.isArray(worker)) {
        worker.forEach(currentWorker => currentWorker.terminate());
      } else {
        worker?.terminate();
      }
      this.abortWorkers_ = [];
      this.abortController_ = null;
      this.isGenerating_ = false;
      this.updateUI_();
    }
  }
}


function createAbortError_() {
  return new DOMException('Optimized ZIP processing aborted',
      'AbortError');
}


function throwIfAborted_(signal) {
  if (signal.aborted) {
    throw createAbortError_();
  }
}


function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Could not encode PNG'));
      }
    }, 'image/png');
  });
}


async function loadOxipngWasm_(signal) {
  if (oxipngWasmModule) {
    throwIfAborted_(signal);
    return oxipngWasmModule;
  }
  if (!oxipngWasmPromise) {
    setOxipngWasmState_('loading');
    oxipngWasmPromise = (async () => {
      try {
        const response = await fetch(
            OXIPNG_WASM_URL,
            {cache: 'force-cache'});
        if (!response.ok) {
          throw new Error(
              `Could not download oxipng WASM (${response.status})`);
        }
        const module = await WebAssembly.compile(
            await response.arrayBuffer());
        oxipngWasmModule = module;
        setOxipngWasmState_('ready');
        return module;
      } catch (error) {
        oxipngWasmPromise = null;
        setOxipngWasmState_('error');
        throw error;
      }
    })();
  }
  const wasmModule = await oxipngWasmPromise;
  throwIfAborted_(signal);
  return wasmModule;
}


function initWorker_(worker, wasmModule, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      cleanup();
      reject(createAbortError_());
    };
    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };
    const onMessage = event => {
      if (event.data.type === 'loaded') {
        cleanup();
        resolve();
      } else if (event.data.type === 'error') {
        cleanup();
        reject(new Error(event.data.message));
      }
    };
    const onError = event => {
      cleanup();
      reject(new Error(event.message || 'oxipng worker failed'));
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort, {once: true});
    if (signal?.aborted) {
      onAbort();
      return;
    }
    worker.postMessage({type: 'init', wasmModule});
  });
}


function optimizeInWorker_(worker, inputBytes, signal) {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now();
    const cleanup = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(createAbortError_());
    };
    const onMessage = event => {
      if (event.data.type === 'loaded') {
        return;
      }
      if (event.data.type === 'result') {
        cleanup();
        resolve({
          bytes: new Uint8Array(event.data.bytes),
          durationMs: performance.now() - startedAt,
        });
        return;
      }
      if (event.data.type === 'error') {
        cleanup();
        reject(new Error(event.data.message));
      }
    };
    const onError = event => {
      cleanup();
      reject(new Error(event.message || 'oxipng worker failed'));
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort, {once: true});
    if (signal?.aborted) {
      onAbort();
      return;
    }
    worker.postMessage(
        {type: 'optimize', bytes: inputBytes.buffer},
        [inputBytes.buffer]);
  });
}


const ESTIMATE_PROFILE_KEY =
    'asset-studio:oxipng-estimate-profile:v1';


function loadEstimateProfile_() {
  try {
    const stored = localStorage.getItem(ESTIMATE_PROFILE_KEY);
    if (!stored) {
      return {
        overheads: [],
      };
    }
    const parsed = JSON.parse(stored);
    return {
      overheads: Array.isArray(parsed.overheads) ? parsed.overheads : [],
    };
  } catch {
    return {
      overheads: [],
    };
  }
}


function median_(values) {
  if (!values.length) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}


function densityAreaScale_(fileName) {
  if (/mipmap-mdpi(?:\/|$)/.test(fileName)) {
    return 1;
  }
  if (/mipmap-hdpi(?:\/|$)/.test(fileName)) {
    return 2.25;
  }
  if (/mipmap-xhdpi(?:\/|$)/.test(fileName)) {
    return 4;
  }
  if (/mipmap-xxhdpi(?:\/|$)/.test(fileName)) {
    return 9;
  }
  if (/mipmap-xxxhdpi(?:\/|$)/.test(fileName)) {
    return 16;
  }
  return 1;
}


function fitAreaDurationModel_(samples) {
  const validSamples = samples.filter(sample =>
      Number.isFinite(sample.areaScale)
      && sample.areaScale > 0
      && Number.isFinite(sample.timeMs)
      && sample.timeMs > 0);
  if (!validSamples.length) {
    return {predict: () => 1000};
  }
  const exponent = 1.15;
  const powerScales = validSamples.map(sample =>
      sample.timeMs / sample.areaScale ** exponent);
  const powerScale = median_(powerScales);
  return {
    predict: areaScale =>
        Math.max(1, powerScale * areaScale ** exponent),
  };
}


function formatTickerTime_(milliseconds) {
  const seconds = Math.max(0, milliseconds / 1000);
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes} m ${remainingSeconds.toFixed(1).padStart(4, '0')} s`;
}


function formatBytes_(bytes) {
  if (bytes === 0) {
    return '0 bytes';
  }
  const units = ['bytes', 'KiB', 'MiB', 'GiB'];
  const negative = bytes < 0;
  const absolute = Math.abs(bytes);
  const unitIndex = Math.min(
      Math.floor(Math.log(absolute) / Math.log(1024)),
      units.length - 1);
  const value = absolute / (1024 ** unitIndex);
  const formatted = unitIndex === 0
      ? String(absolute)
      : value.toFixed(value >= 10 ? 1 : 2);
  return `${negative ? '-' : ''}${formatted} ${units[unitIndex]}`;
}
