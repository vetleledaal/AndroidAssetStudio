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

import {Effects} from './effects';

export const Drawing = {};

Drawing.context = function(size) {
  var canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  canvas.style.setProperty('image-rendering', 'optimizeQuality', null);
  return canvas.getContext('2d');
};

Drawing.drawCenterInside = function(dstCtx, src, dstRect, srcRect) {
  if (srcRect.w / srcRect.h > dstRect.w / dstRect.h) {
    var h = srcRect.h * dstRect.w / srcRect.w;
     Drawing.drawImageScaled(dstCtx, src,
        srcRect.x, srcRect.y,
        srcRect.w, srcRect.h,
        dstRect.x, dstRect.y + (dstRect.h - h) / 2,
        dstRect.w, h);
  } else {
    var w = srcRect.w * dstRect.h / srcRect.h;
     Drawing.drawImageScaled(dstCtx, src,
        srcRect.x, srcRect.y,
        srcRect.w, srcRect.h,
        dstRect.x + (dstRect.w - w) / 2, dstRect.y,
        w, dstRect.h);
  }
};

Drawing.drawCenterCrop = function(dstCtx, src, dstRect, srcRect) {
  if (srcRect.w / srcRect.h > dstRect.w / dstRect.h) {
    var w = srcRect.h * dstRect.w / dstRect.h;
    Drawing.drawImageScaled(dstCtx, src,
        srcRect.x + (srcRect.w - w) / 2, srcRect.y,
        w, srcRect.h,
        dstRect.x, dstRect.y,
        dstRect.w, dstRect.h);
  } else {
    var h = srcRect.w * dstRect.h / dstRect.w;
    Drawing.drawImageScaled(dstCtx, src,
        srcRect.x, srcRect.y + (srcRect.h - h) / 2,
        srcRect.w, h,
        dstRect.x, dstRect.y,
        dstRect.w, dstRect.h);
  }
};

Drawing.drawImageScaled = function(dstCtx, src, sx, sy, sw, sh, dx, dy, dw, dh) {
  if (dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) {
    console.error('Width/height must be at least 0');
    return;
  }

  src = src.canvas || src;

  if (src instanceof HTMLCanvasElement && drawPixelArtScaled_(dstCtx, src, sx, sy, sw, sh, dx, dy, dw, dh)) {
    return;
  }

  // algorithm: when scaling down, downsample by at most a factor of 2 per iteration
  // to avoid poor browser downsampling
  while (dw < sw / 2 || dh < sh / 2) {
    let tmpDw = Math.ceil(Math.max(dw, sw / 2));
    let tmpDh = Math.ceil(Math.max(dh, sh / 2));
    let tmpCtx = Drawing.context({ w: tmpDw, h: tmpDh });

    tmpCtx.clearRect(0, 0, tmpDw, tmpDh);
    tmpCtx.drawImage(src, sx, sy, sw, sh, 0, 0, tmpDw, tmpDh);

    src = tmpCtx.canvas;
    sx = sy = 0;
    sw = tmpDw;
    sh = tmpDh;
  }

  dstCtx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
};

let pixelArtCache_ = new WeakMap();

// Returns the pixels and grid of a canvas holding pixel art, or null for any other canvas.
function getPixelArt_(canvas) {
  if (!pixelArtCache_.has(canvas)) {
    let art = null;
    if (canvas.width && canvas.height) {
      // read a copy, as browsers scale a canvas differently once its pixels were read
      let copy = document.createElement('canvas');
      copy.width = canvas.width;
      copy.height = canvas.height;
      let copyCtx = copy.getContext('2d', { willReadFrequently: true });
      copyCtx.drawImage(canvas, 0, 0);
      let imageData = copyCtx.getImageData(0, 0, canvas.width, canvas.height);
      let grid = findPixelGrid_(imageData);
      art = grid && { imageData, grid };
    }
    pixelArtCache_.set(canvas, art);
  }
  return pixelArtCache_.get(canvas);
}

// Pixel art that was enlarged by a whole factor only changes color on a regular grid
// that is coarser than a single pixel. Returns a point on that grid, or null if there's none.
function findPixelGrid_(imageData) {
  let {width, height} = imageData;
  let px = new Uint32Array(imageData.data.buffer);
  let gcd = (a, b) => b ? gcd(b, a % b) : a;
  let pitch = 0, firstX = -1, firstY = -1;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (x && px[i] != px[i - 1]) {
        firstX = firstX < 0 ? x : firstX;
        pitch = gcd(pitch, Math.abs(x - firstX));
      }
      if (y && px[i] != px[i - width]) {
        firstY = firstY < 0 ? y : firstY;
        pitch = gcd(pitch, Math.abs(y - firstY));
      }
      if (pitch == 1) {
        return null;
      }
    }
  }
  return pitch > 1 ? { x: Math.max(firstX, 0), y: Math.max(firstY, 0) } : null;
}

// For each destination pixel, lists the source pixels it covers as [index, weight, ...].
function pixelCoverage_(s, sLen, sMax, d, dLen) {
  let ratio = sLen / dLen;
  let spans = [];
  for (let p = Math.floor(d); p < d + dLen; p++) {
    let from = s + (Math.max(p, d) - d) * ratio;
    let to = s + (Math.min(p + 1, d + dLen) - d) * ratio;
    let span = [];
    for (let i = Math.max(0, Math.floor(from)); i < Math.min(sMax, Math.ceil(to)); i++) {
      span.push(i, (Math.min(to, i + 1) - Math.max(from, i)) / ratio);
    }
    spans.push(span);
  }
  return spans;
}

// Smooth scaling smears the hard edges of pixel art, so average exactly the source area
// under each destination pixel instead. Returns false if src isn't pixel art.
function drawPixelArtScaled_(dstCtx, src, sx, sy, sw, sh, dx, dy, dw, dh) {
  let art = getPixelArt_(src);
  if (!art) {
    return false;
  }

  let x0 = Math.max(0, Math.floor(sx));
  let y0 = Math.max(0, Math.floor(sy));
  let w = Math.min(src.width, Math.ceil(sx + sw)) - x0;
  let h = Math.min(src.height, Math.ceil(sy + sh)) - y0;

  // nudge by less than a pixel so the art's grid lands on destination pixels; otherwise
  // every edge would be blended, even at whole-number scales
  let gridX = dx + (art.grid.x - sx) * dw / sw;
  let gridY = dy + (art.grid.y - sy) * dh / sh;
  dx += Math.round(gridX) - gridX;
  dy += Math.round(gridY) - gridY;
  let cols = pixelCoverage_(sx - x0, sw, w, dx, dw);
  let rows = pixelCoverage_(sy - y0, sh, h, dy, dh);
  let outW = cols.length;
  let outH = rows.length;

  // horizontal pass, into premultiplied color
  let s = art.imageData.data;
  let tmp = new Float32Array(Math.max(h, 0) * outW * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < outW; x++) {
      let span = cols[x];
      let t = (y * outW + x) * 4;
      for (let k = 0; k < span.length; k += 2) {
        let i = ((y0 + y) * src.width + x0 + span[k]) * 4;
        let a = s[i + 3] * span[k + 1];
        tmp[t] += s[i] * a;
        tmp[t + 1] += s[i + 1] * a;
        tmp[t + 2] += s[i + 2] * a;
        tmp[t + 3] += a;
      }
    }
  }

  // vertical pass
  let outCtx = Drawing.context({ w: outW, h: outH });
  let outData = outCtx.createImageData(outW, outH);
  let o = outData.data;
  for (let y = 0; y < outH; y++) {
    let span = rows[y];
    for (let x = 0; x < outW; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < span.length; k += 2) {
        let t = (span[k] * outW + x) * 4;
        r += tmp[t] * span[k + 1];
        g += tmp[t + 1] * span[k + 1];
        b += tmp[t + 2] * span[k + 1];
        a += tmp[t + 3] * span[k + 1];
      }
      if (a > 0) {
        let i = (y * outW + x) * 4;
        o[i] = r / a;
        o[i + 1] = g / a;
        o[i + 2] = b / a;
        o[i + 3] = a;
      }
    }
  }

  outCtx.putImageData(outData, 0, 0);
  dstCtx.drawImage(outCtx.canvas, Math.round(dx), Math.round(dy));
  return true;
}

Drawing.drawLayers = function(dstCtx, size, layerTree) {
  drawLayer_(dstCtx, layerTree);

  function drawLayer_(dstCtx, layer) {
    let layerCtx = Drawing.context(size);

    if (layer.children) {
      drawGroup_(layerCtx, layer);
    } else if (layer.draw) {
      layer.draw(layerCtx);
    }

    if (layer.effects) {
      // apply effects in a new buffer
      let effectsCtx = Drawing.context(size);
      Effects.fx(layer.effects, effectsCtx, layerCtx, size);
      layerCtx = effectsCtx;
    }

    dstCtx.drawImage(layerCtx.canvas, 0, 0);
  }

  function drawGroup_(dstCtx, group) {
    let dstCtxStack = [dstCtx];

    group.children.filter(layer => !!layer).forEach(layer => {
      drawLayer_(dstCtxStack[dstCtxStack.length - 1], layer);
      if (layer.mask) {
        // draw future layers into a separate buffer (later gets masked)
        let maskedContentCtx = Drawing.context(size);
        dstCtxStack.push(maskedContentCtx);
      }
    });

    while (dstCtxStack.length > 1) {
      let targetCtx = dstCtxStack[dstCtxStack.length - 2];
      let contentCtx = dstCtxStack[dstCtxStack.length - 1];
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'source-atop';
      targetCtx.drawImage(contentCtx.canvas, 0, 0);
      targetCtx.restore();
      dstCtxStack.pop();
    }
  }
};
