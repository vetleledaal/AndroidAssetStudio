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

import {Field} from './field';
import {createElement} from '../dom';

export class RangeField extends Field {
  createUi(container) {
    const fieldContainer = super.createUi(container).querySelector('.form-field-container');
    this.el_ = createElement('div', 'form-field-range', {id: this.getHtmlId()});
    fieldContainer.append(this.el_);

    this.rangeEl_ = createElement('input', '', {
      type: 'range',
      min: this.params_.min ?? 0,
      max: this.params_.max ?? 100,
      step: this.params_.step ?? 1,
      id: this.getHtmlId(),
      'aria-labelledby': this.baseEl_.querySelector(':scope > label')?.id,
    });
    this.rangeEl_.value = this.getValue();
    this.rangeEl_.addEventListener('input',
        () => this.setValue(Number(this.rangeEl_.value) || 0, true));
    this.el_.append(this.rangeEl_);

    if (this.params_.textFn || this.params_.showText) {
      this.params_.textFn = this.params_.textFn || (d => d);
      this.textEl_ = createElement('div', 'form-field-range-text');
      this.textEl_.textContent = this.params_.textFn(this.getValue());
      this.el_.append(this.textEl_);
    }
  }

  getValue() {
    var value = this.value_;
    if (typeof value != 'number') {
      value = this.params_.defaultValue;
      if (typeof value != 'number')
        value = 0;
    }
    return value;
  }

  setValue(val, pauseUi) {
    let oldValue = this.value_;
    this.value_ = val;
    if (!pauseUi) {
      this.rangeEl_.value = val;
    }
    if (this.textEl_) {
      this.textEl_.textContent = this.params_.textFn(val);
    }
    this.notifyChanged_(val, oldValue);
  }

  serializeValue() {
    return this.getValue();
  }

  deserializeValue(s) {
    this.setValue(Number(s)); // don't use parseInt nor parseFloat
  }
}
