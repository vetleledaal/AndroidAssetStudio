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

export class TextField extends Field {
  createUi(container) {
    const fieldContainer = super.createUi(container).querySelector('.form-field-container');
    this.el_ = createElement('input', 'form-field-text', {
      type: 'text',
      id: this.getHtmlId(),
      'aria-labelledby': this.baseEl_.querySelector(':scope > label')?.id,
      placeholder: this.params_.placeholder
    });
    this.el_.value = this.getValue();
    this.el_.addEventListener('input', event => {
      const oldValue = this.getValue();
      const newValue = event.currentTarget.value;
      if (oldValue != newValue) {
        this.setValue(newValue, true);
      }
    });
    fieldContainer.append(this.el_);
  }

  getValue() {
    var value = this.value_;
    if (typeof value != 'string') {
      value = this.params_.defaultValue || '';
    }
    return value;
  }

  setValue(val, pauseUi) {
    let oldValue = this.value_;
    this.value_ = val;
    if (!pauseUi) {
      this.el_.value = val;
    }
    this.notifyChanged_(val, oldValue);
  }

  serializeValue() {
    return this.getValue();
  }

  deserializeValue(s) {
    this.setValue(s);
  }
}
