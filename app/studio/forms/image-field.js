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

import {Form} from './form';
import {Field} from './field';
import {TextField} from './text-field';
import {RangeField} from './range-field';
import {BooleanField} from './boolean-field';
import {EnumField} from '.';

import {Util} from '../util';
import {createElement} from '../dom';

import * as studio from '../index';

import {CLIPART_NAMES} from './image-field-clipart';
import googleFontFamilies from '../google-fonts.json';

const webFontLoads = new Map();
const FAVICON_ENGINE_URL = 'https://asset-studio-favicons.pixelman.workers.dev';
const FAVICON_CACHE_KEY = 'assetStudioFaviconCache_v1';
const FAVICON_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
/**
 * Represents a form field for image values.
 */
export class ImageField extends Field {
  constructor(id, params) {
    super(id, params);
    this.valueType_ = null;
    this.textParams_ = {};
    this.imageParams_ = {};
    this.clipartSrc_ = null;
    this.lastNotifiedValue_ = {};
    this.spaceFormValues_ = {}; // cache
    this.fetchedImages_ = [];
    this.selectedFetchedImage_ = null;
  }

  createUi(container) {
    const fieldUI = super.createUi(container);
    const fieldContainer = fieldUI.querySelector('.form-field-container');

    // Set up drag+drop on the entire field container
    fieldUI.classList.add('form-field-image');
    // Drop target bound to imageParamsEl after it is created below

    // Create radio buttons
    this.el_ = createElement('div', 'form-field-buttonset', {id: this.getHtmlId()});
    fieldContainer.append(this.el_);

    var types;
    if (this.params_.imageOnly) {
      types = [
        ['image', 'Select image']
      ];
    } else {
      types = [
        ['image', 'Image'],
        ['clipart', 'Clipart'],
        ['text', 'Text']
      ];
    }

    var typeEls = {};

    types.forEach(([id, label]) => {
      const inputId = `${this.getHtmlId()}-${id}`;
      this.el_.append(createElement('input', '', {
        type: 'radio',
        name: this.getHtmlId(),
        id: inputId,
        value: id
      }));
      typeEls[id] = createElement('label', '', {for: inputId, tabindex: 0});
      typeEls[id].textContent = label;
      this.el_.append(typeEls[id]);
    });

    // Prepare UI for the 'image' type
    this.fileEl_ = createElement('input', 'form-image-hidden-file-field', {
      id: this.getHtmlId(),
      type: 'file',
      accept: 'image/*'
    });
    this.fileEl_.addEventListener('change', () => this.loadImage_(this.fileEl_.files));
    this.el_.append(this.fileEl_);

    typeEls.image.addEventListener('click', () => {
      this.setValueType_('image');
      this.renderValueAndNotifyChanged_();
    });

    let imageParamsEl = createElement(
        'div', 'form-image-type-params form-image-type-params-image is-hidden');
    fieldContainer.append(imageParamsEl);

    let urlBarEl = createElement('div', 'form-image-url-bar');
    imageParamsEl.append(urlBarEl);

    let urlInputEl = createElement('input', 'form-image-url-input', {
      type: 'text',
      placeholder: 'Enter website URL (e.g. google.com) or image link',
      spellcheck: 'false'
    });
    urlBarEl.append(urlInputEl);

    let urlClearBtn = createElement('button', 'form-image-url-clear-btn', {
      type: 'button',
      title: 'Clear URL',
      'aria-label': 'Clear URL'
    });
    urlClearBtn.innerHTML = '<i class="material-icons">close</i>';
    urlBarEl.append(urlClearBtn);

    let urlSearchBtn = createElement('button', 'form-image-url-search-btn', {
      type: 'button',
      title: 'Fetch icons from URL'
    });
    urlSearchBtn.innerHTML = '<i class="material-icons">arrow_forward</i>';
    urlBarEl.append(urlSearchBtn);

    let syncUrlBarState = () => {
      let hasText = urlInputEl.value.trim().length > 0;
      urlBarEl.classList.toggle('has-value', hasText);
      urlSearchBtn.disabled = !hasText;
    };

    syncUrlBarState();

    let triggerFetch = () => {
      let val = urlInputEl.value.trim();
      if (val) {
        this.fetchImagesFromUrl_(val);
      }
    };

    urlSearchBtn.addEventListener('click', triggerFetch);
    urlInputEl.addEventListener('input', syncUrlBarState);
    urlClearBtn.addEventListener('click', () => {
      urlInputEl.value = '';
      syncUrlBarState();
      this.fetchedImages_ = [];
      this.renderImageInitialState_(urlInputEl);
      urlInputEl.focus();
    });
    urlInputEl.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        triggerFetch();
      } else if (ev.key === 'Escape' && urlInputEl.value.length > 0) {
        ev.preventDefault();
        urlClearBtn.click();
      }
    });

    let actionToolbarEl = createElement('div', 'form-image-action-toolbar');
    imageParamsEl.append(actionToolbarEl);

    const toolbarLeftEl = createElement('div', 'form-image-toolbar-left');
    actionToolbarEl.append(toolbarLeftEl);

    const uploadButton = createElement('button', 'form-image-upload-btn', {type: 'button'});
    uploadButton.innerHTML = '<i class="material-icons">file_upload</i> Upload image';
    uploadButton.addEventListener('click', () => this.fileEl_.click());
    toolbarLeftEl.append(uploadButton);

    const dropHint = createElement('span', 'form-image-drop-hint');
    dropHint.textContent = 'or drop file here';
    toolbarLeftEl.append(dropHint);

    this.viewMode_ = 'grid';
    try {
      let savedView = localStorage.getItem('assetStudioIconViewMode');
      if (savedView === 'card' || savedView === 'grid') {
        this.viewMode_ = savedView;
      }
    } catch (e) {}

    let viewToggleEl = createElement('div', 'form-image-view-toggle');
    viewToggleEl.innerHTML = `
      <button type="button" class="view-toggle-btn ${this.viewMode_ === 'grid' ? 'is-active' : ''}" data-view="grid" title="Grid view">
        <i class="material-icons">view_module</i>
      </button>
      <button type="button" class="view-toggle-btn ${this.viewMode_ === 'card' ? 'is-active' : ''}" data-view="card" title="Card view (detailed)">
        <i class="material-icons">view_agenda</i>
      </button>
    `;
    actionToolbarEl.append(viewToggleEl);

    viewToggleEl.querySelectorAll('.view-toggle-btn').forEach(button => button
        .addEventListener('click', ev => {
      let mode = ev.currentTarget.dataset.view;
      if (mode === this.viewMode_) return;
      this.viewMode_ = mode;
      viewToggleEl.querySelectorAll('.view-toggle-btn').forEach(toggle => {
        toggle.classList.toggle('is-active', toggle.dataset.view === mode);
      });
      try {
        localStorage.setItem('assetStudioIconViewMode', mode);
      } catch (e) {}
      if (this.fetchedImages_ && this.fetchedImages_.length > 0) {
        this.renderImageGrid_(this.fetchedImages_);
      }
    }));

    this.setupDropTarget_(imageParamsEl);
    this.setupDropTarget_(actionToolbarEl);

    this.imageResultsContainerEl_ = createElement(
        'div', 'form-image-results-container cancel-parent-scroll');
    imageParamsEl.append(this.imageResultsContainerEl_);

    this.imageGridEl_ = createElement('div', 'form-image-grid');
    this.imageResultsContainerEl_.append(this.imageGridEl_);

    this.imageStateEl_ = createElement('div', 'form-image-state-message');
    this.imageResultsContainerEl_.append(this.imageStateEl_);

    this.imageFooterEl_ = createElement('div', 'form-image-footer');
    imageParamsEl.append(this.imageFooterEl_);

    let bgSelectorEl = createElement('div', 'form-image-bg-selector');
    bgSelectorEl.innerHTML = `
          <span class="bg-selector-label">Bg:</span>
          <div class="bg-swatches">
            <button type="button" class="bg-swatch is-active" data-bg="checker" title="Checkerboard (Transparent)"></button>
            <button type="button" class="bg-swatch" data-bg="#ffffff" title="Light / White" style="background-color: #ffffff;"></button>
            <button type="button" class="bg-swatch" data-bg="#212121" title="Dark / Charcoal" style="background-color: #212121;"></button>
            <button type="button" class="bg-swatch" data-bg="#1976d2" title="Vivid Blue" style="background-color: #1976d2;"></button>
            <button type="button" class="bg-swatch" data-bg="#009688" title="Vivid Teal" style="background-color: #009688;"></button>
            <button type="button" class="bg-swatch" data-bg="#ff9800" title="Vivid Amber" style="background-color: #ff9800;"></button>
            <label class="bg-swatch bg-swatch-custom" title="Custom color">
              <input type="color" value="#673ab7" class="bg-color-picker-input">
            </label>
          </div>
        `;
    this.imageFooterEl_.append(bgSelectorEl);

    this.imageFooterMetaEl_ = createElement('div', 'form-image-footer-meta');
    this.imageFooterMetaEl_.innerHTML = '<span>Sorted by highest quality</span>';
    this.imageFooterEl_.append(this.imageFooterMetaEl_);

    let setBackdrop = (bgValue, isCustom) => {
      bgSelectorEl.querySelectorAll('.bg-swatch').forEach(swatch => {
        swatch.classList.remove('is-active');
      });
      let activeSwatch = isCustom
        ? bgSelectorEl.querySelector('.bg-swatch-custom')
        : bgSelectorEl.querySelector(`.bg-swatch[data-bg="${CSS.escape(bgValue)}"]`);
      activeSwatch?.classList.add('is-active');

      let dynStyle = document.querySelector('#dynamic-thumb-style');
      if (!dynStyle) {
        dynStyle = createElement('style', '', {id: 'dynamic-thumb-style'});
        document.head.append(dynStyle);
      }

      if (bgValue === 'checker') {
        this.imageResultsContainerEl_.style.setProperty('--thumb-bg', '#fff');
        this.imageResultsContainerEl_.style.setProperty('--thumb-pattern',
            'linear-gradient(45deg, #eee 25%, transparent 25%), linear-gradient(-45deg, #eee 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #eee 75%), linear-gradient(-45deg, transparent 75%, #eee 75%)');
        dynStyle.textContent = '.form-image-card-thumb { background-color: #fff !important; background-image: linear-gradient(45deg, #eee 25%, transparent 25%), linear-gradient(-45deg, #eee 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #eee 75%), linear-gradient(-45deg, transparent 75%, #eee 75%) !important; }';
      } else {
        this.imageResultsContainerEl_.style.setProperty('--thumb-bg', bgValue);
        this.imageResultsContainerEl_.style.setProperty('--thumb-pattern', 'none');
        dynStyle.textContent =
            `.form-image-card-thumb { background-color: ${bgValue} !important; background-image: none !important; }`;
      }

      try {
        localStorage.setItem('assetStudioThumbBg', bgValue);
      } catch (e) {}
    };

    bgSelectorEl.querySelectorAll('.bg-swatch:not(.bg-swatch-custom)').forEach(swatch => {
      swatch.addEventListener('click', event => {
        event.preventDefault();
        setBackdrop(event.currentTarget.dataset.bg, false);
      });
    });

    let customColorInput = bgSelectorEl.querySelector('.bg-color-picker-input');
    const updateCustomColor = event => setBackdrop(event.currentTarget.value, true);
    customColorInput.addEventListener('input', updateCustomColor);
    customColorInput.addEventListener('change', updateCustomColor);

    try {
      let savedBg = localStorage.getItem('assetStudioThumbBg');
      if (savedBg) {
        let isCustomColor = savedBg.startsWith('#') &&
            !bgSelectorEl.querySelector(`.bg-swatch[data-bg="${CSS.escape(savedBg)}"]`);
        if (isCustomColor) customColorInput.value = savedBg;
        setBackdrop(savedBg, isCustomColor);
      }
    } catch (e) {}

    this.renderImageInitialState_(urlInputEl);

    // Prepare UI for the 'clipart' type
    if (!this.params_.imageOnly) {
      let clipartParamsEl = createElement(
          'div', 'form-image-type-params form-image-type-params-clipart is-hidden');
      fieldContainer.append(clipartParamsEl);

      let clipartListEl = createElement(
          'div', 'form-image-clipart-list cancel-parent-scroll');
      clipartParamsEl.append(clipartListEl);

      CLIPART_NAMES.forEach(clipartSrc => {
        const item = createElement('div', 'form-image-clipart-item', {
          'data-name': clipartSrc,
          title: clipartSrc
        });
        item.classList.add('material-icons');
        item.textContent = clipartSrc;
        item.addEventListener('click', () => this.queueClipartSelection_(clipartSrc));
        clipartListEl.append(item);
      });

      this.$clipartItems = [...clipartListEl.querySelectorAll('.form-image-clipart-item')];

      let clipartFilterEl = createElement(
          'input', 'form-image-clipart-filter', {placeholder: 'Find clipart'});
      clipartFilterEl.addEventListener('input', event => {
          let val = event.currentTarget.value.toLowerCase()
              .replace(/[^a-z0-9]+/g, '');
          if (!val) {
            this.$clipartItems.forEach(item => item.hidden = false);
          } else {
            this.$clipartItems.forEach(item => {
              let name = item.title.toLowerCase()
                  .replace(/[^a-z0-9]+/g, '');
              item.hidden = name.indexOf(val) < 0;
            });
          }
        });
      clipartParamsEl.prepend(clipartFilterEl);

      var clipartAttributionEl = createElement(
          'div', 'form-image-clipart-attribution');
      clipartAttributionEl.innerHTML = `
              For clipart sources, visit
              <a target="_blank"
                 class="external-link"
                 href="https://github.com/google/material-design-icons">
              Material Design Icons on GitHub</a>
              `;
      clipartParamsEl.append(clipartAttributionEl);

      typeEls.clipart.addEventListener('click', () => {
        this.setValueType_('clipart');
        this.renderValueAndNotifyChanged_();
      });

      // Prepare UI for the 'text' type
      var textParamsEl = createElement(
          'div', 'form-subform form-image-type-params form-image-type-params-text is-hidden');
      fieldContainer.append(textParamsEl);

      let fontFamilyField;
      this.textForm_ = new Form({
        id: `${this.form_.id_}-${this.id_}-textform`,
        container: textParamsEl,
        fields: [
          new TextField('text', {
            title: 'Text',
          }),
          (fontFamilyField = new EnumField('font', {
            title: 'Font',
            helpText: 'From fonts.google.com'
          }))
        ]
      });
      this.loadGoogleWebFontsList_().then(fonts => fontFamilyField.setOptions([''].concat(fonts)));

      let tryLoadWebFontDebounced_ = Util.debounce(500, () => this.tryLoadWebFont_());
      this.textForm_.onChange(() => {
        var values = this.textForm_.getValues();
        this.textParams_.text = values.text;
        this.textParams_.fontStack = values.font || 'Roboto, sans-serif';
        tryLoadWebFontDebounced_();
        this.renderValueAndNotifyChanged_();
      });

      typeEls.text.addEventListener('click', () => {
        this.setValueType_('text');
        this.renderValueAndNotifyChanged_();
      });
    }

    // Create spacing subform
    if (!this.params_.noTrimForm) {
      let spaceFormContainer = createElement('div', 'form-subform');
      fieldContainer.append(spaceFormContainer);
      this.spaceFormValues_ = {};
      this.spaceForm_ = new Form({
        id: `${this.form_.id_}-${this.id_}-spaceform`,
        container: spaceFormContainer,
        fields: [
          (this.spaceFormTrimField_ = new BooleanField('trim', {
            title: 'Trim whitespace',
            defaultValue: true,
            offText: `Don't trim`,
            onText: 'Trim'
          })),
          (this.spaceFormPaddingField_ = new RangeField('pad', {
            title: 'Padding',
            defaultValue: this.params_.defaultValuePadding || 0,
            min: -0.1,
            max: 0.5, // 1/2 of min(width, height)
            step: 0.05,
            textFn(v) {
              return (v * 100).toFixed(0) + '%';
            }
          })),
        ]
      });
      this.spaceForm_.onChange(() => {
        this.spaceFormValues_ = this.spaceForm_.getValues();
        this.renderValueAndNotifyChanged_();
      });
      this.spaceFormValues_ = this.spaceForm_.getValues();
    } else {
      this.spaceFormValues_ = {};
    }

    // Create image preview element
    if (!this.params_.noPreview) {
      this.imagePreview_ = createElement('canvas', 'form-image-preview');
      this.imagePreview_.hidden = true;
      fieldContainer.parentElement.append(this.imagePreview_);
    }

    if (this.params_.defaultValueClipart) {
      setTimeout(() => {
        if (!this.valueType_) {
          this.loadClipart_(this.params_.defaultValueClipart);
        }
      }, 0);
    } else {
      setTimeout(() => {
        if (!this.valueType_) {
          this.setValueType_('image');
        }
      }, 0);
    }
  }

  setupDropTarget_(el) {
    let target = (this.params_.dropTarget && this.params_.dropTarget !== document.body && this.params_.dropTarget !== document)
        ? this.params_.dropTarget
        : el;
    target = typeof target === 'string' ? document.querySelector(target) : target;
    let enterLeaveTimeout;

    target.classList.add('form-field-drop-target');
    target.addEventListener('dragenter', ev => {
          ev.preventDefault();
          if (enterLeaveTimeout) {
            clearTimeout(enterLeaveTimeout);
            enterLeaveTimeout = null;
          }
          target.classList.add('drag-hover');
        });
    target.addEventListener('dragleave', ev => {
          ev.preventDefault();
          if (enterLeaveTimeout) {
            clearTimeout(enterLeaveTimeout);
          }
          enterLeaveTimeout = setTimeout(() => target.classList.remove('drag-hover'), 100);
        });
    target.addEventListener('dragover', ev => {
          ev.preventDefault();
          if (enterLeaveTimeout) {
            clearTimeout(enterLeaveTimeout);
            enterLeaveTimeout = null;
          }
          ev.dataTransfer.dropEffect = 'copy';
        });
    target.addEventListener('drop', ev => {
          target.classList.remove('drag-hover');
          ev.stopPropagation();
          ev.preventDefault();
          this.loadImage_(ev.dataTransfer.files);
        });
  }

  loadImage_(fileList) {
    ImageField.loadImageFromFileList(fileList).then(ret => {
      if (!ret) {
        return;
      }

      this.setValueType_('image');
      this.imageParams_ = ret;
      this.imageFilename_ = ret.name.replace(/\.[^.]+?$/, ''); // basename

      Util.loadImageFromUri(ret.uri).then(img => {
        let w = img.naturalWidth || 0;
        let h = img.naturalHeight || 0;
        let aspect = ImageField.formatAspectRatio(w, h, ret.isSvg);
        let uploadedItem = {
          name: ret.name,
          uri: ret.uri,
          isSvg: ret.isSvg,
          width: w,
          height: h,
          aspectRatioStr: aspect,
          qualityScore: 9999999
        };
        this.fetchedImages_ = [uploadedItem].concat(
          (this.fetchedImages_ || []).filter(item => item.name !== uploadedItem.name)
        );
        this.renderImageGrid_(this.fetchedImages_);
        this.selectFetchedImage_(uploadedItem);
      }).catch(() => {
        this.renderValueAndNotifyChanged_();
      });
    });
  }

  renderImageInitialState_(urlInputEl) {
    this.imageResultsContainerEl_?.classList.remove('is-hidden');
    this.imageFooterEl_?.classList.remove('is-hidden');
    if (!this.imageGridEl_ || !this.imageStateEl_) return;
    this.imageGridEl_.replaceChildren();
    this.imageGridEl_.hidden = true;
    this.imageStateEl_.hidden = false;
    this.imageStateEl_.innerHTML = `
      <i class="material-icons">image_search</i>
      <div class="state-title">Fetch icons from any website</div>
      <div class="state-subtitle">Enter a website URL above or pick a sample:</div>
      <div class="quick-sample-chips">
        <span class="sample-chip" data-domain="google.com">google.com</span>
        <span class="sample-chip" data-domain="github.com">github.com</span>
        <span class="sample-chip" data-domain="apple.com">apple.com</span>
        <span class="sample-chip" data-domain="spotify.com">spotify.com</span>
      </div>
    `;

    this.imageStateEl_.querySelectorAll('.sample-chip').forEach(chip => chip
        .addEventListener('click', event => {
      let domain = event.currentTarget.dataset.domain;
      if (urlInputEl) {
        urlInputEl.value = domain;
        urlInputEl.dispatchEvent(new Event('input', {bubbles: true}));
      }
      this.fetchImagesFromUrl_(domain);
    }));
  }

  renderImageLoadingState_(hostname) {
    this.imageResultsContainerEl_?.classList.remove('is-hidden');
    this.imageFooterEl_?.classList.remove('is-hidden');
    if (this.imageFooterMetaEl_) {
      this.imageFooterMetaEl_.textContent = 'Searching...';
    }
    if (!this.imageGridEl_ || !this.imageStateEl_) return;
    const escapeHostname = document.createElement('span');
    escapeHostname.textContent = String(hostname);
    this.imageGridEl_.replaceChildren();
    this.imageGridEl_.hidden = true;
    this.imageStateEl_.hidden = false;
    this.imageStateEl_.innerHTML = `
      <div class="form-image-spinner"></div>
      <div class="state-title">Fetching icons from ${escapeHostname.innerHTML}...</div>
      <div class="state-subtitle">Extracting web manifest, touch icons, favicons & brand logos</div>
    `;
  }

  renderImageErrorState_(msg) {
    this.imageResultsContainerEl_?.classList.remove('is-hidden');
    this.imageFooterEl_?.classList.remove('is-hidden');
    if (this.imageFooterMetaEl_) {
      this.imageFooterMetaEl_.textContent = '0 icons';
    }
    if (!this.imageGridEl_ || !this.imageStateEl_) return;
    const escapeMessage = document.createElement('span');
    escapeMessage.textContent = String(msg || 'Could not fetch icons from this URL. Please verify the URL or use the Upload button.');
    this.imageGridEl_.replaceChildren();
    this.imageGridEl_.hidden = true;
    this.imageStateEl_.hidden = false;
    this.imageStateEl_.innerHTML = `
      <i class="material-icons">error_outline</i>
      <div class="state-title">No icons found</div>
      <div class="state-subtitle">${escapeMessage.innerHTML}</div>
    `;
  }

  renderImageGrid_(images) {
    this.imageResultsContainerEl_?.classList.remove('is-hidden');
    this.imageFooterEl_?.classList.remove('is-hidden');
    if (!this.imageGridEl_ || !this.imageStateEl_) return;
    this.imageStateEl_.hidden = true;
    this.imageGridEl_.replaceChildren();
    this.imageGridEl_.hidden = false;
    this.imageGridEl_.classList.toggle('is-card-view', this.viewMode_ === 'card');
    if (this.imageFooterMetaEl_) {
      let count = images.length;
      this.imageFooterMetaEl_.textContent =
          `${count} ${count === 1 ? 'icon' : 'icons'} • Sorted by quality`;
    }

    images.forEach((item, index) => {
      let sourceLabel = item.source || item.name || 'Icon';
      let shortLabel = ImageField.shortSourceLabel(sourceLabel);
      let urlText = item.url || '';
      let shortUrl = urlText ? urlText.replace(/^https?:\/\//i, '') : '';
      let tooltipParts = [
        sourceLabel,
        item.aspectRatioStr,
        item.sizeStr,
        urlText
      ].filter(Boolean);

      let card = createElement('div', 'form-image-result-card', {
        title: tooltipParts.join(' • ')
      });
      card.dataset.uri = item.uri;

      if (this.selectedFetchedImage_ && this.selectedFetchedImage_.uri === item.uri) {
        card.classList.add('is-selected');
      }

      let thumb = createElement('div', 'form-image-card-thumb');

      const image = createElement('img', '', {src: item.uri, alt: sourceLabel});
      thumb.append(image);

      if (this.viewMode_ === 'card') {
        const topSection = createElement('div', 'form-image-card-top');
        card.append(topSection);
        topSection.append(thumb);

        const detailsEl = createElement('div', 'form-image-card-details');
        topSection.append(detailsEl);

        const titleRow = createElement('div', 'form-image-card-title-row');
        detailsEl.append(titleRow);

        const source = createElement('span', 'form-image-card-source');
        source.textContent = sourceLabel;
        titleRow.append(source);

        if (index === 0) {
          const badge = createElement('span', 'form-image-card-badge');
          badge.textContent = 'Best';
          titleRow.append(badge);
        }

        const metaParts = [item.aspectRatioStr, item.sizeStr].filter(Boolean);
        const metaLine = createElement('div', 'form-image-card-meta-line');
        metaLine.textContent = metaParts.join(' · ');
        detailsEl.append(metaLine);

        if (urlText) {
          const urlRow = createElement('div', 'form-image-card-url-row');
          card.append(urlRow);

          const urlLine = createElement('div', 'form-image-card-url-line');
          urlLine.textContent = urlText;
          urlRow.append(urlLine);

          const copyButton = createElement('button', 'form-image-card-copy-btn', {
            type: 'button',
            title: 'Copy URL',
            'aria-label': 'Copy icon URL'
          });
          copyButton.innerHTML = '<i class="material-icons">content_copy</i>';
          copyButton.addEventListener('click', ev => {
            ev.stopPropagation();
            if (navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(urlText).catch(() => {});
            }
            copyButton.innerHTML = '<i class="material-icons">check</i>';
            copyButton.classList.add('is-copied');
            setTimeout(() => {
              copyButton.innerHTML = '<i class="material-icons">content_copy</i>';
              copyButton.classList.remove('is-copied');
            }, 1200);
          });
          urlRow.append(copyButton);
        }
      } else {
        card.append(thumb);
        const name = createElement('div', 'form-image-card-name');
        name.textContent = shortLabel;
        card.append(name);

        const ratio = createElement('div', 'form-image-card-ratio');
        ratio.textContent = item.aspectRatioStr;
        card.append(ratio);

        if (item.sizeStr) {
          const size = createElement('div', 'form-image-card-size');
          size.textContent = item.sizeStr;
          card.append(size);
        }

        if (index === 0) {
          const badge = createElement('span', 'form-image-card-badge');
          badge.textContent = 'Best';
          card.append(badge);
        }
      }

      card.addEventListener('click', () => this.selectFetchedImage_(item));
      this.imageGridEl_.append(card);
    });
  }

  selectFetchedImage_(item) {
    this.selectedFetchedImage_ = item;
    if (this.imageGridEl_) {
      this.imageGridEl_.querySelectorAll('.form-image-result-card').forEach(card => {
        card.classList.toggle('is-selected', card.dataset.uri === item.uri);
      });
    }

    this.setValueType_('image');
    this.imageParams_ = {
      uri: item.uri,
      isSvg: item.isSvg,
      name: item.name
    };
    this.imageFilename_ = item.name.replace(/\.[^.]+?$/, '');
    this.renderValueAndNotifyChanged_();
  }

  async fetchImagesFromUrl_(rawInput) {
    let input = (rawInput || '').trim();
    if (!input) return;

    if (!/^https?:\/\//i.test(input)) {
      input = 'https://' + input;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(input);
    } catch (e) {
      this.renderImageErrorState_('Invalid URL format. Please enter a valid URL.');
      return;
    }

    let hostname = parsedUrl.hostname;
    let isDirectImage = /\.(png|jpe?g|svg|webp|ico|gif)(\?.*)?$/i.test(parsedUrl.pathname);

    if (isDirectImage) {
      this.renderImageLoadingState_(hostname);
      let name = parsedUrl.pathname.split('/').pop() || 'Direct Image';
      ImageField.processCandidateUrls([{ name, source: 'Direct URL', url: input }]).then(loadedImages => {
        if (!loadedImages || loadedImages.length === 0) {
          this.renderImageErrorState_(`Could not load image from ${hostname}.`);
          return;
        }
        this.fetchedImages_ = loadedImages;
        this.renderImageGrid_(loadedImages);
        this.selectFetchedImage_(loadedImages[0]);
      }).catch(err => {
        this.renderImageErrorState_(err.message || 'Error loading image.');
      });
      return;
    }

    let cacheKey = parsedUrl.origin + parsedUrl.pathname;
    let cached = ImageField.getCachedFavicons(cacheKey);
    if (cached && cached.length > 0) {
      this.fetchedImages_ = cached;
      this.renderImageGrid_(cached);
      this.selectFetchedImage_(cached[0]);
      return;
    }

    this.renderImageLoadingState_(hostname);

    try {
      let engineUrl = `${FAVICON_ENGINE_URL}/?url=${encodeURIComponent(input)}`;
      let res = await ImageField.fetchWithTimeout(engineUrl, {}, 12000);
      if (res.ok) {
        let data = await res.json();
        if (data && Array.isArray(data.icons) && data.icons.length > 0) {
          let loadedImages = await Promise.all(data.icons.map(async icon => {
            let dataUri = icon.dataUri;
            if (!dataUri && icon.proxyUrl) {
              let fetched = await ImageField.fetchAsDataUri(icon.proxyUrl, true);
              if (fetched) dataUri = fetched.dataUri;
            }
            if (!dataUri) return null;

            let format = icon.format || 'PNG';
            let isSvg = format === 'SVG' || dataUri.startsWith('data:image/svg+xml');
            let width = icon.width || 0;
            let height = icon.height || 0;

            if (!width || !height) {
              try {
                let img = await Util.loadImageFromUri(dataUri);
                width = width || img.naturalWidth || 0;
                height = height || img.naturalHeight || 0;
              } catch (e) {}
            }

            if (!isSvg && (width < 16 || height < 16)) return null;

            let aspectRatioStr = isSvg
              ? (width && height ? `SVG · ${width}×${height}` : 'SVG · scalable')
              : (icon.icoSizes ? `ICO · ${icon.icoSizes}` : `${format} · ${width}×${height}`);

            let qualityScore = ImageField.computeQualityScore(width, height, isSvg);

            return {
              name: icon.source || 'Icon',
              source: icon.source || 'Icon',
              url: icon.url,
              uri: dataUri,
              isSvg,
              format,
              width,
              height,
              sizeBytes: icon.sizeBytes || 0,
              sizeStr: ImageField.formatBytes(icon.sizeBytes || 0),
              aspectRatioStr,
              qualityScore
            };
          }));

          loadedImages = loadedImages.filter(Boolean);
          if (loadedImages.length > 0) {
            loadedImages.sort((a, b) => b.qualityScore - a.qualityScore);
            ImageField.setCachedFavicons(cacheKey, loadedImages);
            this.fetchedImages_ = loadedImages;
            this.renderImageGrid_(loadedImages);
            this.selectFetchedImage_(loadedImages[0]);
            return;
          }
        }
      }
    } catch (e) {}

    // Fallback: Google Icons only (routed via Worker /proxy)
    try {
      let googleFallback = await ImageField.processCandidateUrls([{
        name: 'Google Icons',
        source: 'Google Icons',
        url: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=256`,
        preferProxy: true
      }]);
      if (googleFallback && googleFallback.length > 0) {
        this.fetchedImages_ = googleFallback;
        this.renderImageGrid_(googleFallback);
        this.selectFetchedImage_(googleFallback[0]);
        return;
      }
    } catch (e) {}

    this.renderImageErrorState_(`No icons could be retrieved from ${hostname}.`);
  }

  loadGoogleWebFontsList_() {
    return Promise.resolve(googleFontFamilies);
  }

  tryLoadWebFont_() {
    let desiredFont = this.textForm_.getValues().font;
    if (this.loadedWebFont_ == desiredFont || !desiredFont) {
      return;
    }
    let load = webFontLoads.get(desiredFont);
    if (!load) {
      let link = document.createElement('link');
      let fontUrl = new URL('https://fonts.googleapis.com/css2');
      fontUrl.searchParams.set('family', desiredFont);
      fontUrl.searchParams.set('display', 'swap');
      link.rel = 'stylesheet';
      link.href = fontUrl;

      load = new Promise((resolve, reject) => {
        link.addEventListener('load', resolve, {once: true});
        link.addEventListener('error', reject, {once: true});
        document.head.append(link);
      }).then(() => document.fonts.load(`16px "${desiredFont.replaceAll('"', '\\"')}"`));
      webFontLoads.set(desiredFont, load);
    }

    load.then(() => {
      if (this.textForm_.getValues().font !== desiredFont) return;
      this.loadedWebFont_ = desiredFont;
      this.renderValueAndNotifyChanged_();
    }).catch(error => {
      webFontLoads.delete(desiredFont);
      console.warn(`Could not load Google Font "${desiredFont}"`, error);
    });
  }

  setValueType_(type) {
    this.valueType_ = type;
    this.el_.querySelectorAll('input').forEach(input => input.checked = false);
    const fieldParent = this.el_.parentElement;
    fieldParent.querySelectorAll('.form-image-type-params').forEach(params => {
      params.classList.add('is-hidden');
    });
    if (type) {
      document.getElementById(`${this.getHtmlId()}-${type}`).checked = true;
      fieldParent.querySelector('.form-image-type-params-' + type)
          .classList.remove('is-hidden');
    }

    if (this.spaceForm_) {
      this.spaceFormTrimField_.setEnabled(true);
      this.spaceFormPaddingField_.setEnabled(true);
      if (type == 'clipart') {
        if (this.params_.clipartNoTrimPadding) {
          this.spaceFormTrimField_.setEnabled(false);
          this.spaceFormTrimField_.setValue(false);
          this.spaceFormPaddingField_.setEnabled(false);
          this.spaceFormPaddingField_.setValue(0);
        }
      } else if (type == 'text') {
        this.spaceFormTrimField_.setEnabled(false);
        this.spaceFormTrimField_.setValue(true);
      }
    }
  }

  loadClipart_(clipartSrc) {
    this.$clipartItems.forEach(item => {
      item.classList.toggle('is-selected', item.dataset.name === clipartSrc);
    });

    this.setValueType_('clipart');
    this.clipartSrc_ = clipartSrc;
    this.renderValueAndNotifyChanged_();
  }

  queueClipartSelection_(clipartSrc) {
    this.$clipartItems.forEach(item => {
      item.classList.toggle('is-selected', item.dataset.name === clipartSrc);
    });

    if (this.clipartSelectionFrame_) {
      cancelAnimationFrame(this.clipartSelectionFrame_);
    }
    if (this.clipartSelectionTimeout_) {
      clearTimeout(this.clipartSelectionTimeout_);
    }

    this.clipartSelectionFrame_ = requestAnimationFrame(() => {
      this.clipartSelectionTimeout_ = setTimeout(() => {
        this.clipartSelectionFrame_ = null;
        this.clipartSelectionTimeout_ = null;
        this.loadClipart_(clipartSrc);
      }, 0);
    });
  }

  clearValue() {
    this.valueType_ = null;
    this.valueCtx_ = null;
    this.valueOrigImg_ = null;
    this.fileEl_.value = '';
    if (this.imagePreview_) {
      this.imagePreview_.hidden = true;
    }
  }

  getValue() {
    let name = null;
    switch (this.valueType_) {
      case 'image':
        name = this.imageFilename_;
        break;

      case 'clipart':
        name = this.clipartSrc_;
        break;

      case 'text':
        name = this.textParams_.text;
        break;
    }

    return {
      ctx: this.valueCtx_,
      origImg: this.valueOrigImg_,
      type: this.valueType_,
      name
    };
  }

  notifyChanged_(newValue, oldValue) {
    super.notifyChanged_(newValue, oldValue);
    this.lastNotifiedValue_ = Object.assign({}, newValue);
  }

  // this function is asynchronous
  renderValueAndNotifyChanged_() {
    if (!this.valueType_) {
      this.valueCtx_ = null;
      this.valueOrigImg_ = null;
      this.notifyChanged_(this.getValue(), this.lastNotifiedValue_);
      return;
    }

    if (this.renderTimeout_) {
      clearTimeout(this.renderTimeout_);
      this.renderTimeout_ = null;
    }

    if (this.rendering_) {
      this.renderTimeout_ = setTimeout(
          () => this.renderValueAndNotifyChanged_(),
          100);
      return;
    }

    this.rendering_ = true;

    this.renderSource_()
        .then(({ctx, size}) => {
          this.computeTrimRect_(ctx, size)
              .then(trimRect => {
                let pad = this.spaceFormValues_.pad || 0;
                let padPx = Math.round(pad * Math.min(trimRect.w, trimRect.h));
                this.valueCtx_ = studio.Drawing.context({
                  w: trimRect.w + padPx * 2,
                  h: trimRect.h + padPx * 2
                });
                this.valueCtx_.drawImage(ctx.canvas,
                    trimRect.x, trimRect.y, trimRect.w, trimRect.h,
                    padPx, padPx, trimRect.w, trimRect.h);

                if (this.imagePreview_) {
                  this.imagePreview_.width = this.valueCtx_.canvas.width;
                  this.imagePreview_.height = this.valueCtx_.canvas.height;

                  let previewCtx = this.imagePreview_.getContext('2d');
                  previewCtx.drawImage(this.valueCtx_.canvas, 0, 0);
                  this.imagePreview_.hidden = false;
                }

                this.rendering_ = false;
                this.notifyChanged_(this.getValue(), this.lastNotifiedValue_);
              });
        }).catch(e => {
          if (e !== 'no uri') {
            console.error('Error: ' + e);
          }
          this.rendering_ = false;
          this.notifyChanged_(this.getValue(), this.lastNotifiedValue_);
        });
  }

  renderSource_() {
    return new Promise((resolve, reject) => {
      // Render the base image (text, clipart, or image)
      switch (this.valueType_) {
        case 'image':
          if (this.imageParams_.uri) {
            Util.loadImageFromUri(this.imageParams_.uri)
                .then(img => {
                  this.valueOrigImg_ = img;
                  let origSize = {
                    w: img.naturalWidth,
                    h: img.naturalHeight
                  };
                  let size = Object.assign({}, origSize);
                  if (this.imageParams_.isSvg && this.params_.maxFinalSize) {
                    if (size.w / size.h > this.params_.maxFinalSize.w / this.params_.maxFinalSize.h) {
                      size.w = this.params_.maxFinalSize.w;
                      size.h = size.w * origSize.h / origSize.w;
                    } else {
                      size.h = this.params_.maxFinalSize.h;
                      size.w = size.h * origSize.w / origSize.h;
                    }
                  }
                  let ctx = studio.Drawing.context(size);
                  // don't specify source width and height because it breaks
                  // SVGs that don't have a width or height set (i.e. viewbox only)
                  // and is irrelevant for PNGs
                  ctx.drawImage(img,
                      // 0, 0, origSize.w, origSize.h,
                      0, 0, size.w, size.h);
                  resolve({ctx, size});
                });
          } else {
            reject('no uri');
          }
          break;

        case 'clipart':
          var size = { w: 1536, h: 1536 };
          var ctx = studio.Drawing.context(size);
          var text = this.clipartSrc_;

          let drawClipart = () => {
            ctx.fillStyle = '#000';
            ctx.font = `${size.h}px/${size.h}px 'Material Icons'`;
            ctx.textBaseline = 'alphabetic';
            ctx.fillText(text, 0, size.h);
            resolve({ctx, size});
          };

          if (document.fonts?.load) {
            document.fonts.load(
                `${size.h}px "Material Icons"`, text)
                .then(drawClipart)
                .catch(drawClipart);
          } else {
            drawClipart();
          }
          break;

        case 'text':
          var size = { w: 6144, h: 1536 };
          var textHeight = size.h * 0.75;
          var ctx = studio.Drawing.context(size);
          var text = this.textParams_.text || '';
          text = ' ' + text + ' ';

          ctx.fillStyle = '#000';
          ctx.font = `bold ${textHeight}px/${size.h}px ${this.textParams_.fontStack}`;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(text, 0, textHeight);
          size.w = Math.ceil(Math.min(ctx.measureText(text).width, size.w) || size.w);

          resolve({ctx, size});
          break;

        default:
          reject('No value type');
      }
    });
  }

  computeTrimRect_(ctx, size) {
    if (this.valueType_ == 'clipart') {
      if (this.trimPromise_ && this.trimPromise_.worker) {
        this.trimPromise_.worker.terminate();
      }

      this.trimPromise_ = studio.Analysis.getTrimRect(ctx, size, 1)
          .then(trimRect => {
            const pad = Math.min(size.w, size.h) * .01;
            Object.assign(trimRect, {
              x: Math.max(Math.floor(trimRect.x - pad), 0),
              y: Math.max(Math.floor(trimRect.y - pad), 0),
              w: Math.ceil(trimRect.w + pad * 2),
              h: Math.ceil(trimRect.h + pad * 2)
            });
            trimRect.w = Math.min(trimRect.w, size.w - trimRect.x);
            trimRect.h = Math.min(trimRect.h, size.h - trimRect.y);
            return trimRect;
          });
      return this.trimPromise_;
    }

    return new Promise((resolve, reject) => {
      if (this.spaceFormValues_.trim) {
        if (this.trimPromise_ && this.trimPromise_.worker) {
          this.trimPromise_.worker.terminate();
        }

        this.trimPromise_ = studio.Analysis.getTrimRect(ctx, size, 1)
            .then(trimRect => {
              let pad = Math.min(size.w, size.h) * .01;
              // pad a little bit to avoid edge artifacts
              Object.assign(trimRect, {
                x: Math.max(Math.floor(trimRect.x - pad), 0),
                y: Math.max(Math.floor(trimRect.y - pad), 0),
                w: Math.ceil(trimRect.w + pad * 2),
                h: Math.ceil(trimRect.h + pad * 2)
              });
              trimRect.w = Math.min(trimRect.w, size.w - trimRect.x);
              trimRect.h = Math.min(trimRect.h, size.h - trimRect.y);
              resolve(trimRect);
            }).catch(reject);
      } else {
        resolve({ x: 0, y: 0, w: size.w, h: size.h });
      }
    });
  }

  serializeValue() {
    let vals = {
      type: this.valueType_,
      clipart: (this.valueType_ == 'clipart') ? this.clipartSrc_ : null,
      text: (this.valueType_ == 'text') ? this.textForm_.getValuesSerialized() : null
    };

    if (this.spaceForm_) {
      vals.space = this.spaceForm_.getValuesSerialized();
    }

    return vals;
  }

  deserializeValue(o) {
    if (o.type) {
      this.setValueType_(o.type);
    }
    if (o.space) {
      this.spaceForm_.setValuesSerialized(o.space);
      this.spaceFormValues_ = this.spaceForm_.getValues();
    }
    if (o.clipart && this.valueType_ == 'clipart') {
      this.loadClipart_(o.clipart);
    }
    if (o.text && this.valueType_ == 'text') {
      this.textForm_.setValuesSerialized(o.text);
      this.tryLoadWebFont_();
    }
  }
}

/**
 * Loads the first valid image from a FileList (e.g. drag + drop source), as a data URI. This method
 * will throw an alert() in case of errors and call back with null.
 * @param {FileList} fileList The FileList to load.
 * @return Returns a promise, with object containing 'uri' field representing
 *      the loaded image. There will also be a 'name' field indicating the file name, if one
 *      is available.
 */
ImageField.loadImageFromFileList = function(fileList) {
  return new Promise((resolve, reject) => {
    fileList = fileList || [];

    let file = Array.from(fileList).find(file => ImageField.isValidFile_(file));

    if (!file) {
      alert('Please choose a valid image file (PNG, JPG, GIF, SVG, etc.)');
      resolve(null);
      return;
    }

    let isSvg = file.type == 'image/svg+xml';

    let fileReader = new FileReader();

    // Closure to capture the file information.
    fileReader.onload = e => resolve({
      isSvg,
      uri: e.target.result,
      name: file.name
    });

    fileReader.onerror = e => {
      switch (e.target.error.code) {
        case e.target.error.NOT_FOUND_ERR:
          alert('File not found!');
          break;

        case e.target.error.NOT_READABLE_ERR:
          alert('File is not readable');
          break;

        case e.target.error.ABORT_ERR:
          break; // noop

        default:
          alert('An error occurred reading this file.');
      }

      resolve(null);
    };

    fileReader.onabort = e => {
      alert('File read cancelled');
      resolve(null);
    };

    fileReader.readAsDataURL(file);
  });
};

ImageField.isValidFile_ = file => !!file.type.toLowerCase().match(/^image\//);

ImageField.shortSourceLabel = function(source) {
  if (!source) return 'Icon';
  let m = source.match(/rel="([^"]+)"/i);
  if (m) return m[1];
  if (source.startsWith('/')) return source.slice(1);
  return source;
};

ImageField.getCachedFavicons = function(cacheKey) {
  try {
    let raw = localStorage.getItem(FAVICON_CACHE_KEY);
    if (!raw) return null;
    let store = JSON.parse(raw);
    let entry = store[cacheKey];
    if (!entry || !entry.ts || !Array.isArray(entry.icons)) return null;
    if (Date.now() - entry.ts > FAVICON_CACHE_TTL_MS) {
      delete store[cacheKey];
      localStorage.setItem(FAVICON_CACHE_KEY, JSON.stringify(store));
      return null;
    }
    return entry.icons;
  } catch (e) {
    return null;
  }
};

ImageField.setCachedFavicons = function(cacheKey, icons) {
  try {
    let raw = localStorage.getItem(FAVICON_CACHE_KEY);
    let store = raw ? JSON.parse(raw) : {};
    store[cacheKey] = { ts: Date.now(), icons };
    // Keep at most 12 most recent entries to avoid localStorage quota issues
    let keys = Object.keys(store);
    if (keys.length > 12) {
      keys.sort((a, b) => (store[a].ts || 0) - (store[b].ts || 0));
      while (keys.length > 12) {
        delete store[keys.shift()];
      }
    }
    localStorage.setItem(FAVICON_CACHE_KEY, JSON.stringify(store));
  } catch (e) {}
};

ImageField.fetchWithTimeout = function(url, options = {}, timeoutMs = 3500) {
  let controller = new AbortController();
  let id = setTimeout(() => controller.abort(), timeoutMs);
  let opts = Object.assign({}, options, { signal: controller.signal });
  return fetch(url, opts)
    .then(res => {
      clearTimeout(id);
      return res;
    })
    .catch(err => {
      clearTimeout(id);
      throw err;
    });
};

ImageField.formatBytes = function(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  let kb = bytes / 1024;
  return kb < 10 ? `${kb.toFixed(1)} KB` : `${Math.round(kb)} KB`;
};

ImageField.detectFormat = function(url, mimeType, dataUri) {
  let mime = (mimeType || '').toLowerCase();
  let lowerUrl = (url || '').toLowerCase();
  if (mime.includes('svg') || lowerUrl.includes('.svg') || (dataUri && dataUri.startsWith('data:image/svg+xml'))) {
    return 'SVG';
  }
  if (mime.includes('icon') || lowerUrl.includes('.ico')) return 'ICO';
  if (mime.includes('webp') || lowerUrl.includes('.webp')) return 'WEBP';
  if (mime.includes('jpeg') || mime.includes('jpg') || /\.(jpe?g)(\?|$)/i.test(lowerUrl)) return 'JPG';
  if (mime.includes('gif') || lowerUrl.includes('.gif')) return 'GIF';
  return 'PNG';
};

ImageField.processCandidateUrls = function(candidates) {
  let seenHashes = new Set();
  let promises = candidates.map(candidate => {
    return ImageField.fetchAsDataUri(candidate.url, !!candidate.preferProxy).then(fetched => {
      if (!fetched || !fetched.dataUri) return null;

      let { dataUri, sizeBytes, format } = fetched;
      let uriKey = dataUri.substring(0, 120) + ':' + dataUri.length;
      if (seenHashes.has(uriKey)) return null;
      seenHashes.add(uriKey);

      let isSvg = format === 'SVG';

      return Util.loadImageFromUri(dataUri).then(img => {
        let width = img.naturalWidth || candidate.w || 0;
        let height = img.naturalHeight || candidate.h || 0;

        if (width < 16 || height < 16) return null;
        if ((candidate.url || '').includes('google.com/s2/favicons') && width === 16 && height === 16) {
          return null;
        }

        let aspectRatioStr = isSvg
          ? (width && height ? `SVG · ${width}×${height}` : 'SVG · scalable')
          : `${format} · ${width}×${height}`;

        let qualityScore = ImageField.computeQualityScore(width, height, isSvg);

        return {
          name: candidate.name,
          source: candidate.source || candidate.name,
          url: candidate.url,
          uri: dataUri,
          isSvg,
          format,
          width,
          height,
          sizeBytes,
          sizeStr: ImageField.formatBytes(sizeBytes),
          aspectRatioStr,
          qualityScore
        };
      }).catch(() => null);
    }).catch(() => null);
  });

  return Promise.all(promises).then(results => results.filter(item => !!item));
};

ImageField.fetchAsDataUri = async function(url, preferProxy = false) {
  if (!url) return null;
  if (url.startsWith('data:')) {
    return {
      dataUri: url,
      sizeBytes: Math.round(url.length * 0.75),
      format: ImageField.detectFormat(url, '', url)
    };
  }

  let targetUrl = preferProxy
    ? `${FAVICON_ENGINE_URL}/proxy?url=${encodeURIComponent(url)}`
    : url;

  try {
    let res = await ImageField.fetchWithTimeout(targetUrl, { mode: 'cors' }, 4500);
    if (res.ok) {
      let blob = await res.blob();
      if (blob.size > 0 && blob.size !== 726) {
        let dataUri = await ImageField.blobToDataUri(blob);
        let format = ImageField.detectFormat(url, blob.type, dataUri);
        return { dataUri, sizeBytes: blob.size, format };
      }
    }
  } catch (e) {}

  if (!preferProxy) {
    try {
      let proxyUrl = `${FAVICON_ENGINE_URL}/proxy?url=${encodeURIComponent(url)}`;
      let res2 = await ImageField.fetchWithTimeout(proxyUrl, {}, 4500);
      if (res2.ok) {
        let blob2 = await res2.blob();
        if (blob2.size > 0 && blob2.size !== 726) {
          let dataUri = await ImageField.blobToDataUri(blob2);
          let format = ImageField.detectFormat(url, blob2.type, dataUri);
          return { dataUri, sizeBytes: blob2.size, format };
        }
      }
    } catch (e) {}
  }

  return null;
};

ImageField.blobToDataUri = function(blob) {
  return new Promise((resolve, reject) => {
    let reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

ImageField.formatAspectRatio = function(w, h, isSvg) {
  if (isSvg && (!w || !h)) {
    return 'Vector • 1:1';
  }
  if (!w || !h) {
    return '1:1';
  }

  let ratio = w / h;
  let label = '1:1';

  if (Math.abs(ratio - 1) <= 0.05) {
    label = '1:1';
  } else if (Math.abs(ratio - 16 / 9) <= 0.05) {
    label = '16:9';
  } else if (Math.abs(ratio - 4 / 3) <= 0.05) {
    label = '4:3';
  } else if (Math.abs(ratio - 3 / 2) <= 0.05) {
    label = '3:2';
  } else if (Math.abs(ratio - 2 / 1) <= 0.05) {
    label = '2:1';
  } else if (Math.abs(ratio - 9 / 16) <= 0.05) {
    label = '9:16';
  } else {
    label = ratio > 1 ? `${ratio.toFixed(1)}:1` : `1:${(1 / ratio).toFixed(1)}`;
  }

  if (isSvg) {
    return `Vector • ${w}×${h}`;
  }
  return `${label} • ${w}×${h}`;
};

ImageField.computeQualityScore = function(w, h, isSvg) {
  if (isSvg) {
    return 10000000 + (w * h || 500000);
  }
  let pixels = (w || 0) * (h || 0);
  let ratio = (w && h) ? (w / h) : 1;
  let isSquare = Math.abs(ratio - 1) <= 0.05;
  // Prioritize square launcher icons
  let squareBonus = isSquare ? 3.0 : (ratio >= 0.7 && ratio <= 1.4 ? 1.8 : 0.8);
  return pixels * squareBonus;
};

// Prevent outer page scrolling while a nested scrollable list can consume the wheel.
document.addEventListener('wheel', event => {
  const scrollElement = event.target.closest('.cancel-parent-scroll');
  if (!scrollElement || !event.deltaY) return;
  const scrollingUp = event.deltaY < 0;
  const canScrollUp = scrollElement.scrollTop > 0;
  const canScrollDown =
      scrollElement.scrollTop + scrollElement.clientHeight < scrollElement.scrollHeight - 1;
  if ((scrollingUp && canScrollUp) || (!scrollingUp && canScrollDown)) {
    scrollElement.scrollTop += event.deltaY;
    event.preventDefault();
  }
}, {passive: false});
