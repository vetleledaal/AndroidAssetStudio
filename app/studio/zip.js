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
  BlobWriter,
  Data64URIReader,
  TextReader,
  ZipWriter,
} from '@zip-js/zip-js/lib/zip-core-custom.js';

import {Util} from './util';


export const Zip = {
  createDownloadifyZipButton(element, options) {
    return new DownloadZipButton(element, options);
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
