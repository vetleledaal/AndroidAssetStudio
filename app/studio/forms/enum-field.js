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

export class EnumField extends Field {
  createUi(container) {
    const fieldContainer = super.createUi(container).querySelector('.form-field-container');

    if (this.params_.buttons) {
      this.el_ = createElement('div', 'form-field-buttonset', {id: this.getHtmlId()});
      fieldContainer.append(this.el_);

    } else {
      this.el_ = createElement('div', 'form-field-select', {id: this.getHtmlId()});
      fieldContainer.append(this.el_);

      this.selectEl_ = createElement('select', '', {id: this.getHtmlId()});
      this.selectEl_.addEventListener('input',
          event => this.setValueInternal_(event.currentTarget.value, true));
      this.el_.append(this.selectEl_);
    }

    this.setOptions(this.params_.options);
  }

  setOptions(options) {
    if (!this.el_) {
      return;
    }

    options = (options || []).map(option =>
        (typeof option == 'string')
            ? {id: option, title: String(option)}
            : option);

    if (this.params_.buttons) {
      this.el_.replaceChildren();
      (options || []).forEach(option => {
        const id = `${this.getHtmlId()}-${option.id}`;
        const input = createElement('input', '', {
          type: 'radio',
          name: this.getHtmlId(),
          id,
          value: option.id
        });
        input.addEventListener('change',
            event => this.setValueInternal_(event.currentTarget.value, false));
        const label = createElement('label', '', {for: id, tabindex: 0});
        label.innerHTML = option.title;
        this.el_.append(input, label);
      });
    } else {
      this.selectEl_.replaceChildren();
      (options || []).forEach(option => {
        const optionElement = createElement('option', '', {value: option.id});
        optionElement.textContent = option.title;
        this.selectEl_.append(optionElement);
      });
    }

    this.setValueInternal_(this.getValue());
  }

  getValue() {
    var value = this.value_;
    if (value === undefined) {
      value = this.params_.defaultValue;
      if (value === undefined && this.params_.options && this.params_.options.length) {
        let firstOption = this.params_.options[0];
        value = ('id' in firstOption) ? firstOption.id : String(firstOption);
      }
    }
    return value;
  }

  setValue(val, pauseUi) {
    this.setValueInternal_(val, pauseUi);
  }

  setValueInternal_(val, pauseUi) {
    let oldValue = this.value_;
    // Note, this needs to be its own function because setValue gets
    // overridden in BooleanField and we need access to this method
    // from createUi.
    this.value_ = val;
    if (!pauseUi) {
      if (this.params_.buttons) {
        this.el_.querySelectorAll('input').forEach(input => {
          input.checked = input.value == val;
        });
      } else {
        this.selectEl_.value = val;
      }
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
