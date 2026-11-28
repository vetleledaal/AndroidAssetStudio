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

import {colord} from 'colord';
import {Component, createRef, render} from 'preact';
import {HexColorInput, RgbColorPicker, RgbaColorPicker} from 'react-colorful';

import {Field} from './field';
import {createElement} from '../dom';

const PRESET_COLORS = [
  '#f44336', '#e91e63', '#9c27b0', '#673ab7',
  '#3f51b5', '#2196f3', '#03a9f4', '#00bcd4',
  '#009688', '#4caf50', '#8bc34a', '#cddc39',
  '#ffeb3b', '#ffc107', '#ff9800', '#ff5722',
  '#9e9e9e', '#607d8b', '#ffffff', '#000000',
];

class ColorPickerWidget extends Component {
  constructor(props) {
    super(props);
    this.widgetRef = createRef();
    this.state = {
      displayColorPicker: false,
      color: props.color || {r:0,g:0,b:0,a:1},
    };

    this.handleClick = this.handleClick.bind(this);
    this.handleClose = this.handleClose.bind(this);
    this.handleChange = this.handleChange.bind(this);
    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  handleKeyDown(event){
    if (event.keyCode === 27) {
      this.handleClose();
    }
  }

  handleClick() {
    let r = this.widgetRef.current.getBoundingClientRect();
    this.setState({
      displayColorPicker: !this.state.displayColorPicker,
      widgetLeft: r.x,
      widgetTop: r.y - 270,
    });
  }

  handleClose() {
    this.setState({ displayColorPicker: false });
  }

  handleChange(color) {
    const nextColor = {...this.state.color, ...color};
    this.setState({ color: nextColor });
    if (this.props.onChange) {
      this.props.onChange(nextColor);
    }
  }

  rgbaString(color) {
    return `rgba(${ color.r }, ${ color.g }, ${ color.b }, ${ color.a ?? 1 })`;
  }

  render() {
    const Picker = this.props.showAlpha ? RgbaColorPicker : RgbColorPicker;
    const pickerColor = this.props.showAlpha
        ? this.state.color
        : {
          r: this.state.color.r,
          g: this.state.color.g,
          b: this.state.color.b,
        };
    return (
      <div id={ this.props.id } onKeyDown={ this.handleKeyDown }>
        <button
            ref={ this.widgetRef }
            type="button"
            className="form-field-color-widget"
            aria-label={ this.props.title || 'Choose color' }
            onClick={ this.handleClick }>
          <div className="form-field-color-widget-swatch" style={{
            color: this.rgbaString(this.state.color)
          }} />
        </button>
        { this.state.displayColorPicker
            ? <div className="form-field-color-popup-container" style={{
                  left: this.state.widgetLeft,
                  top: this.state.widgetTop,
                }}>
                <div className="form-field-color-popup-cover" onClick={ this.handleClose } />
                <div className={ `form-field-color-picker ${this.props.showAlpha ? 'has-alpha' : ''}` }>
                  <Picker color={ pickerColor } onChange={ this.handleChange } />
                  <div className="form-field-color-picker-preview"
                       style={{ color: this.rgbaString(pickerColor) }} />
                  <div className="form-field-color-picker-fields">
                    <label className="hex">
                      <HexColorInput
                          color={ colord(pickerColor).toHex().slice(0, 7) }
                          onChange={ value => this.handleChange({
                            ...colord(value.startsWith('#') ? value : `#${value}`).toRgb(),
                            a: pickerColor.a
                          }) } />
                      <span>Hex</span>
                    </label>
                    { ['r', 'g', 'b'].map(channel =>
                      <label key={ channel }>
                        <input
                            type="text"
                            inputMode="numeric"
                            value={ pickerColor[channel] }
                            onChange={ event => this.handleChange({
                              [channel]: Math.max(0, Math.min(255, Number(event.target.value)))
                            }) } />
                        <span>{ channel.toUpperCase() }</span>
                      </label>
                    ) }
                    { this.props.showAlpha &&
                      <label>
                        <input
                            type="text"
                            inputMode="numeric"
                            value={ Math.round(pickerColor.a * 100) }
                            onChange={ event => this.handleChange({
                              a: Math.max(0, Math.min(100, Number(event.target.value))) / 100
                            }) } />
                        <span>A</span>
                      </label>
                    }
                  </div>
                  <div className="form-field-color-picker-presets">
                    { PRESET_COLORS.map(preset =>
                      <button
                          key={ preset }
                          type="button"
                          title={ preset }
                      aria-label={`Use preset ${preset}`}
                          style={{ backgroundColor: preset }}
                          onClick={ () => this.handleChange(colord(preset).toRgb()) } />
                    ) }
                  </div>
                </div>
              </div>
            : null }
      </div>
    )
  }
}

export class ColorField extends Field {
  createUi(container) {
    const fieldContainer = super.createUi(container).querySelector('.form-field-container');

    let update_ = color => this.setValue(color, true);

    const root = createElement('div');
    fieldContainer.append(root);
    render(
      <ColorPickerWidget
          ref={(c) => this.pickerWidget = c}
          id={ this.getHtmlId() }
          title={ this.params_.title }
          color={ this.getValue().toRgb() }
          showAlpha={ this.params_.alpha }
          onChange={ update_ } />,
      root);
  }

  getValue() {
    return this.value_ || colord(this.params_.defaultValue || '#000');
  }

  setValue(val, pauseUi) {
    let oldValue = this.value_;
    this.value_ = colord(val || this.params_.defaultValue || '#000');
    if (!pauseUi && this.pickerWidget) {
      this.pickerWidget.setState({ color: this.value_.toRgb() });
    }
    this.notifyChanged_(this.value_, oldValue);
  }

  serializeValue() {
    return this.getValue().toRgbString();
  }

  deserializeValue(s) {
    this.setValue(s);
  }
}
