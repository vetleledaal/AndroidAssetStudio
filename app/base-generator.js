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

import * as studio from './studio';
import './bg-color-suggester.js';

const DENSITIES = new Set(['xxxhdpi', 'xxhdpi', 'xhdpi', 'hdpi', 'mdpi']);
const REGENERATE_DEBOUNCE_TIME = 200;


export class BaseGenerator {
  constructor() {
    window.assetStudioCurrentGenerator = this;
    this.regenerateDebounced_ = studio.Util.debounce(
        REGENERATE_DEBOUNCE_TIME,
        () => this.regenerate());

    this.setupZipper();
    this.setupOutputUi();
    this.setupOutputSlots();
    this.setupForm();
    studio.Hash.bindFormToDocumentHash(this.form);
  }

  setupZipper() {
    this.zipper = studio.Zip.createDownloadifyZipButton(
        document.querySelector('#download-zip-button'));
    if (this.supportsOptimizedPngDownload) {
      this.optimizedZipper = studio.Zip.createOptimizedDownloadifyZipButton(
          document.querySelector('#download-optimized-zip-button'));
    }
  }

  setupOutputUi() {
    // grid toggle
    if (this.gridOverlaySvg) {
      let defaultChecked = ('assetStudioShowGrid' in localStorage)
          ? localStorage.assetStudioShowGrid === 'true'
          : true;
      document.querySelector('#grid-toggle').checked = defaultChecked;
      document.querySelector('.outputs-panel').classList.toggle('show-grid', defaultChecked);

      document.querySelector('#grid-toggle').addEventListener('click', event => {
        let checked = event.currentTarget.checked;
        localStorage.assetStudioShowGrid = String(checked);
        document.querySelector('.outputs-panel').classList.toggle('show-grid', checked);
      });
    } else {
      const gridToggleContainer = document.querySelector('#grid-toggle-container');
      if (gridToggleContainer) {
        gridToggleContainer.hidden = true;
      }
    }

    // additional slots toggle
    document.querySelector('.outputs-additional-toggle')?.addEventListener('click',
        () => document.querySelector('.outputs-panel').classList.toggle('is-showing-all'));
  }

  setupOutputSlots() {
    this.densities.forEach(density => {
      this.createImageOutputSlot_({
        container: document.querySelector(
            density == 'xxxhdpi' ? '.outputs-main' : '.outputs-additional'),
        id: density,
        label: density
      });
    });
    this.ensureGridOverlays_();
  }

  ensureGridOverlays_() {
    if (!this.gridOverlaySvg) {
      return;
    }
    document.querySelectorAll('.outputs-image-container')
        .forEach(imageContainer => {
          if (!imageContainer.querySelector('.outputs-image-overlay')) {
            const overlay = document.createElement('div');
            overlay.className = 'outputs-image-overlay';
            overlay.innerHTML = this.gridOverlaySvg;
            imageContainer.append(overlay);
          }
        });
  }

  get densities() {
    return DENSITIES;
  }

  createImageOutputSlot_(params) {
    const existingImage = params.container.querySelector(
        `[data-id="out-icon-${params.id}"]`);
    if (existingImage) {
      const imageContainer = existingImage.parentElement;
      if (this.gridOverlaySvg && !imageContainer.querySelector('.outputs-image-overlay')) {
        const overlay = document.createElement('div');
        overlay.className = 'outputs-image-overlay';
        overlay.innerHTML = this.gridOverlaySvg;
        imageContainer.append(overlay);
      }
      return existingImage.closest('.outputs-image-block') ||
          imageContainer.parentElement;
    }

    const imageContainer = document.createElement('div');
    imageContainer.className = 'outputs-image-container';
    const image = document.createElement('img');
    image.className = 'outputs-image';
    image.alt = `${params.label} Android asset preview`;
    image.dataset.id = `out-icon-${params.id}`;
    imageContainer.append(image);

    if (this.gridOverlaySvg) {
      const overlay = document.createElement('div');
      overlay.className = 'outputs-image-overlay';
      overlay.innerHTML = this.gridOverlaySvg;
      imageContainer.append(overlay);
    }

    const block = document.createElement('div');
    block.className = 'outputs-image-block';
    const label = document.createElement('div');
    label.className = 'outputs-label';
    label.textContent = params.label;
    block.append(label, imageContainer);
    params.container.append(block);
    return block;
  }

  setImageForSlot_(id, url) {
    const image = document.querySelector(`[data-id="out-icon-${id}"]`);
    if (image) {
      image.src = url;
    }
  }

  setupForm() {
  }

  regenerate() {
  }
}
