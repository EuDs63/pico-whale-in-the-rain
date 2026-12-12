// Desktop smoke test for the WebXR control flow, without a headset.
// Run after bundling: node tests/xr-test.cjs [path-to-app.html]
// The mock replaces only the WebXR runtime. Chromium compiles the app's real
// shaders and draws into the WebGL canvas with one viewport for each eye.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {existsSync} = require('node:fs');
const {chromium} = require('playwright');
const file = path.resolve(process.argv[2] || path.join(__dirname, '..', '借雨见鲸.html'));
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

function emulateHeadset() {
  const size = 256;
  const trace = window.xrTrace = {
    mode: null, reference: null, poses: 0, views: [0,0], frames: [], joints: 0,
    desktopDraws: 0, ended: false, errors: []
  };
  const proto = WebGL2RenderingContext.prototype;
  proto.makeXRCompatible = async function() {};
  // Use Three's XRWebGLLayer path. A null framebuffer selects the default
  // canvas, resized by WebXRManager to display two 256x256 eye views.
  Object.defineProperty(window, 'XRWebGLBinding', {value: undefined});
  Object.defineProperty(window, 'XRWebGLLayer', {value: class {
    constructor(session, context) {
      this.framebuffer = null;
      this.framebufferWidth = size * 2;
      this.framebufferHeight = size;
      this.context = context;
      this.fixedFoveation = 0;
    }
    getViewport(view) {
      const eye = view.eye === 'right' ? 1 : 0;
      trace.views[eye]++;
      return {x: eye * size, y: 0, width: size, height: size};
    }
  }});

  let counts;
  for (const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
    const native = proto[name];
    proto[name] = function(...args) {
      if (this.canvas.id === 'sea') {
        if (counts) {
          const [x,y,w,h] = this.getParameter(this.VIEWPORT);
          if ((x === 0 || x === size) && !y && w === size && h === size) counts[x / size]++;
        } else if (trace.ended) trace.desktopDraws++;
      }
      return native.apply(this, args);
    };
  }

  function inspect(gl) {
    const pixels = new Uint8Array(2 * size * size * 4);
    gl.readPixels(0, 0, 2 * size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const error = gl.getError();
    if (error) trace.errors.push('gl.getError = ' + error);
    const brightest = [0,0], darkest = [765,765];
    let changed = 0;
    for (let y = 0; y < size; ++y) for (let x = 0; x < size; ++x) {
      const offset = 4 * (2 * size * y + x);
      let left;
      for (let eye = 0; eye < 2; eye++) {
        const i = offset + eye * size * 4;
        const l = pixels[i] + pixels[i+1] + pixels[i+2];
        if (!eye) left = l;
        else if (Math.abs(l - left) > 6) changed++;
        brightest[eye] = Math.max(brightest[eye], l);
        darkest[eye] = Math.min(darkest[eye], l);
      }
    }
    return {draws: counts, contrast: brightest.map((v,i)=>v-darkest[i]), changed};
  }

  class Session extends EventTarget {
    constructor() {
      super();
      this.renderState = {depthNear: .1, depthFar: 1000};
      this.inputSources = [{hand:new Map([['index-finger-tip','index'],['thumb-tip','thumb']])}];
      this.enabledFeatures = ['local','viewer'];
      this.environmentBlendMode = 'opaque';
      this.visibilityState = 'visible';
      this.supportedFrameRates = new Float32Array([90]);
      this.frameRate = 90;
    }
    updateRenderState(next) { Object.assign(this.renderState, next); }
    async requestReferenceSpace(type) {
      trace.reference = type;
      return this.reference = new EventTarget();
    }
    requestAnimationFrame(callback) {
      if (trace.ended) return 0;
      return requestAnimationFrame(time => {
        if (trace.ended) return;
        const {depthNear:n, depthFar:f, baseLayer} = this.renderState;
        const projectionMatrix = Float32Array.of(
          1,0,0,0, 0,1,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0
        );
        const yaw = Math.sin(time * .001) * .09;
        const c = Math.cos(yaw), s = Math.sin(yaw);
        function transform(distance) {
          const x = .06 + c * distance, y = .03, z = -.05 - s * distance;
          return {
            matrix: Float32Array.of(c,0,-s,0, 0,1,0,0, s,0,c,0, x,y,z,1),
            position: {x,y,z,w:1},
            orientation: {x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}
          };
        }
        const pose = {
          transform: transform(0),
          views: ['left','right'].map((eye,i) => ({eye, projectionMatrix,
            transform: transform(i === 0 ? -.032 : .032)}))
        };
        const frame = {session: this, predictedDisplayTime: time,
          getJointPose: joint => {
            trace.joints++;
            const pinch=trace.frames.length>=2;
            return {transform: {position: {x: .12+(joint==='index'?0:(pinch?.012:.09)), y:.07, z:-.46}}};
          },
          getViewerPose: reference => {
            if (reference !== this.reference) throw Error('Missing local XR reference space');
            trace.poses++;
            return pose;
          },
          getPose: () => null
        };
        counts = [0,0];
        try {
          const playhead = document.getElementById('seek');
          const testTime = [1,32,65,84][trace.frames.length];
          if(playhead && testTime) {
            playhead.value = testTime;
            playhead.dispatchEvent(new Event('input'));
          }
          callback(time, frame);
          if (trace.frames.length < 4) trace.frames.push(inspect(baseLayer.context));
        } finally { counts = null; }
      });
    }
    cancelAnimationFrame(id) { cancelAnimationFrame(id); }
    async end() {
      if (trace.ended) return;
      trace.ended = true;
      this.dispatchEvent(new Event('end'));
    }
  }
  const xr = new EventTarget();
  xr.isSessionSupported = async mode => mode === 'immersive-vr';
  xr.requestSession = async mode => {
    trace.mode = mode;
    return window.emulatedSession = new Session();
  };
  Object.defineProperty(navigator, 'xr', {value: xr});
}

async function run() {
  assert(existsSync(file), 'Build the app before running the headset mock: ' + file);
  const browser = await chromium.launch({
    executablePath: existsSync(chrome) ? chrome : undefined,
    headless: true,
    args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage({viewport: {width: 800, height: 500}});
  const errors = [];
  page.on('pageerror', err => errors.push(err.stack || err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  const size = () => page.locator('#sea').evaluate(canvas => [canvas.width, canvas.height]);
  page.setDefaultTimeout(20000);
  try {
    await page.addInitScript(emulateHeadset);
    await page.goto(pathToFileURL(file).href);
    const before = await size();
    await page.locator('#xr').click();
    await page.waitForFunction(() => xrTrace.frames.length >= 4 || document.querySelector('dialog[open]'));
    const trace = await page.evaluate(() => window.xrTrace);
    assert.equal(trace.mode, 'immersive-vr');
    assert.equal(trace.reference, 'local');
    assert(trace.poses >= 4 && trace.views.every(n => n >= 4));
    assert.deepEqual(trace.errors, []);
    assert.equal(trace.frames.length, 4);
    assert(trace.joints>=8, 'Read both finger joints on each frame');
    assert(trace.frames[1].draws[0]>trace.frames[0].draws[0], 'The whale should become visible');
    for (const frame of trace.frames) {
      assert(frame.draws.every(n => n > 0), 'Both eyes must issue GL draws');
      assert(frame.contrast.every(n => n > 20), 'Both eyes must have a nonuniform image');
      assert(frame.changed > 32, 'Stereo views must differ');
    }
    await page.evaluate(() => window.emulatedSession.end());
    await page.waitForFunction(() => xrTrace.ended && xrTrace.desktopDraws > 0);
    assert.deepEqual(await size(), before, 'Desktop canvas must be restored');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({sw: 'SwiftShader', mock: true, before,
      ...await page.evaluate(() => window.xrTrace), errors}, null, 2));
  } catch (err) {
    console.error({errors, report: await page.evaluate(() => ({trace: window.xrTrace,
      dialog: document.querySelector('dialog[open]')?.textContent})).catch(() => null)});
    throw err;
  } finally { await browser.close(); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
