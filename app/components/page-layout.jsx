import {h} from 'preact';
import {useEffect} from 'preact/hooks';

export const routeDetails = {
  launcher: {
    title: 'Launcher icon generator',
    bodyClass: 'page-launcher-icon-generator',
    load: () => import('../pages/launcher-icon-generator'),
    exportName: 'LauncherIconGenerator',
  },
  'app-shortcut': {
    title: 'App shortcut icon generator',
    bodyClass: 'page-app-shortcut-icon-generator',
    load: () => import('../pages/app-shortcut-icon-generator'),
    exportName: 'AppShortcutIconGenerator',
  },
  notification: {
    title: 'Notification icon generator',
    bodyClass: 'page-notification-icon-generator',
    load: () => import('../pages/notification-icon-generator'),
    exportName: 'NotificationIconGenerator',
  },
  generic: {
    title: 'Generic icon generator',
    bodyClass: 'page-generic-icon-generator',
    load: () => import('../pages/generic-icon-generator'),
    exportName: 'GenericIconGenerator',
  },
  actionbar: {
    title: 'Action bar/tab icon generator',
    bodyClass: 'page-actionbar-icon-generator',
    load: () => import('../pages/action-bar-icon-generator'),
    exportName: 'ActionBarIconGenerator',
  },
  ninepatch: {
    title: 'Simple nine-patch generator',
    bodyClass: 'page-nine-patch-generator',
    load: () => import('../pages/ninepatch/nine-patch-generator'),
    exportName: 'NinePatchGenerator',
  },
};

function PageHeader({title}) {
  return (
    <header className="page-header">
      <a className="page-header-back-button icon-button theme-dark" href="./index.html">
        <i className="material-icons">arrow_back</i>
      </a>
      <a className="page-header-crumb" href="./index.html">Android Asset Studio</a>
      <h1 className="page-header-title">{title}</h1>
      <div className="page-header-links">
        <button type="button" className="icon-button theme-dark page-header-theme-toggle"
            title="Switch to dark theme" aria-label="Toggle dark mode">
          <i className="material-icons">brightness_4</i>
        </button>
        <a target="_blank" className="external-link"
            href="https://github.com/vetleledaal/AndroidAssetStudio">Source on GitHub</a>
      </div>
    </header>
  );
}

function StandardGenerator({routeName}) {
  const previewSizes = {
    launcher: 192,
    'app-shortcut': 192,
    notification: 96,
    generic: 128,
    actionbar: 96,
  };
  const previewSize = previewSizes[routeName] || 192;
  return (
    <main>
      <div className="inputs-panel"><div id="inputs-form"></div></div>
      <div className="outputs-panel">
        <label id="grid-toggle-container" className="checkbox">
          <input id="grid-toggle" type="checkbox" /> Show grid
        </label>
        <label id="pixel-art-toggle-container" className="checkbox" hidden>
          <input id="pixel-art-toggle" type="checkbox" /> Pixel art
        </label>
        <div className="download-actions">
          <button id="download-zip-button" className="fab-button">
            <i className="material-icons">file_download</i>
            <span className="tooltip">Download ZIP</span>
          </button>
          {routeName === 'launcher' && (
            <button id="download-optimized-zip-button"
                className="fab-button optimized-download-button"
                type="button"
                aria-label="Download optimized ZIP">
              <i className="material-icons optimized-download-mark"
                  aria-hidden="true">compress</i>
              <span className="tooltip">Download optimized ZIP</span>
            </button>
          )}
        </div>
        {routeName === 'launcher' && (
          <div id="optimized-download-status"
              className="optimized-download-status" hidden role="status"
              aria-live="polite">
            <div className="optimized-download-status-header">
              <strong id="optimized-download-title">oxipng</strong>
              <button id="optimized-download-status-close"
                  type="button" aria-label="Close status">&times;</button>
            </div>
            <div className="optimized-download-status-body">
              <div id="optimized-download-confirmation"
                  className="optimized-download-confirmation" hidden>
                <p id="optimized-download-confirmation-text">
                  Download the optimized ZIP?
                </p>
                <div className="optimized-download-confirmation-actions">
                  <button id="optimized-download-confirm-cancel"
                      className="optimized-download-confirm-cancel"
                      type="button">Close</button>
                  <button id="optimized-download-confirm"
                      className="optimized-download-confirm"
                      type="button">Download</button>
                </div>
              </div>
              <div className="optimized-download-progress">
                <button id="optimized-download-ring"
                    className="optimized-download-ring"
                    style={{'--progress': '0%'}}
                    type="button"
                    disabled
                    role="progressbar"
                    aria-valuemin="0"
                    aria-valuemax="5"
                    aria-valuenow="0"
                    data-ready="false">
                  <span id="optimized-download-progress">0/5</span>
                  <span className="optimized-download-ring-icon"
                      aria-hidden="true">
                    <i className="material-icons">file_download</i>
                  </span>
                </button>
                <div className="optimized-download-progress-copy">
                  <strong id="optimized-download-progress-title">Preparing</strong>
                  <span id="optimized-download-estimate">0.0 s / --</span>
                </div>
              </div>
              <div id="optimized-download-icon-rows"
                  className="optimized-download-icon-rows"></div>
              <div id="optimized-download-summary"
                  className="optimized-download-summary">
                <div>
                  <span>Input</span>
                  <strong id="optimized-download-input-size">--</strong>
                </div>
                <div>
                  <span>Output</span>
                  <strong id="optimized-download-output-size">--</strong>
                </div>
                <div className="optimized-download-saved-summary">
                  <span>Saved</span>
                  <strong id="optimized-download-saved-size">--</strong>
                </div>
              </div>
            </div>
          </div>
        )}
        <div className="outputs-items">
          <div className="outputs-main">
            <div className="outputs-image-block">
              <div className="outputs-label">xxxhdpi</div>
              <div className="outputs-image-container">
                <img
                    className="outputs-image"
                    data-id="out-icon-xxxhdpi"
                    width={previewSize}
                    height={previewSize}
                    alt="xxxhdpi Android asset preview"
                    aria-hidden="true" />
              </div>
            </div>
          </div>
          <div className="outputs-additional-toggle">See all</div>
          <div className="outputs-additional"></div>
        </div>
      </div>
    </main>
  );
}

function NinePatchGenerator() {
  return (
    <main>
      <div className="inputs-panel"><div id="inputs-form"></div></div>
      <div className="nine-patch-editor-area">
        <div className="stage-top-toolbar">
          <label className="field-label">Edit mode</label>
          <div className="stage-which form-field-buttonset">
            <input id="stage-stretch" name="stage-which" type="radio" value="stretch" defaultChecked />
            <label htmlFor="stage-stretch">Stretch region</label>
            <input id="stage-padding" name="stage-which" type="radio" value="padding" />
            <label htmlFor="stage-padding">Content padding</label>
            <input id="stage-opticalbounds" name="stage-which" type="radio" value="opticalbounds" />
            <label htmlFor="stage-opticalbounds">Optical bounds</label>
          </div>
        </div>
        <div className="nine-patch-stage">
          <div className="stage-canvas-container">
            <div className="empty">Drag or select a source graphic to get started.</div>
          </div>
        </div>
        <div className="stage-bottom-toolbar">
          <button className="form-field-button find-region-button editor-button" disabled>Auto-stretch</button>
          <button className="form-field-button trim-button trim-edge-button">Trim edge transparency</button>
          <button className="form-field-button trim-button trim-stretch-button">Trim stretch region</button>
          <div className="flex"></div>
          <label className="field-label">Matte</label>
          <div className="stage-matte-color form-field-buttonset">
            <input id="matte-light" name="stage-matte-color" type="radio" value="light" defaultChecked />
            <label htmlFor="matte-light">Light</label>
            <input id="matte-dark" name="stage-matte-color" type="radio" value="dark" />
            <label htmlFor="matte-dark">Dark</label>
          </div>
        </div>
      </div>
      <div className="outputs-preview-sidebar" data-view="preview">
        <div className="outputs-preview-tabs tabs">
          <input id="tab-preview" name="outputs-preview-tabs" type="radio" value="preview" defaultChecked />
          <label htmlFor="tab-preview">Preview</label>
          <input id="tab-outputs" name="outputs-preview-tabs" type="radio" value="output" />
          <label htmlFor="tab-outputs">Assets</label>
        </div>
        <button id="download-zip-button" className="fab-button">
          <i className="material-icons">file_download</i>
          <span className="tooltip">Download ZIP</span>
        </button>
        <div className="nine-patch-preview-area-container">
          <div className="preview-area">
            <label id="preview-with-content-container" className="checkbox">
              <input id="preview-with-content" type="checkbox" /> With content
            </label>
            <div className="preview-stage">
              <div><canvas></canvas><div className="text-preview"></div></div>
            </div>
          </div>
        </div>
        <div className="outputs-panel">
          <div className="outputs-items">
            <div className="outputs-main"></div>
            <div className="outputs-additional-toggle">See all</div>
            <div className="outputs-additional"></div>
          </div>
        </div>
      </div>
    </main>
  );
}

export function PageLayoutShell({routeName}) {
  const route = routeDetails[routeName];
  if (!route) return null;
  return (
    <>
      <PageHeader title={route.title} />
      {route.title === 'Simple nine-patch generator'
        ? <NinePatchGenerator />
        : <StandardGenerator routeName={routeName} />}
    </>
  );
}

export function PageLayout() {
  const routeName = document.body.dataset.generator;
  const route = routeDetails[routeName];
  if (!route) return null;

  document.body.className = route.bodyClass;
  useEffect(() => {
    let active = true;
    if (window.assetStudioCurrentGenerator) {
      return;
    }
    route.load().then(module => {
      if (active) {
        window.assetStudioCurrentGenerator =
            new module[route.exportName]();
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PageLayoutShell routeName={routeName} />
  );
}
