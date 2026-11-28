// SRK HyperFrames — Windows 11 desktop studio
// By Dr. M. Rajkumar · ShazVerse Technologies
// Built on HyperFrames by HeyGen (https://github.com/heygen-com/hyperframes), Apache License 2.0.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');

const APP_NAME = 'SRK HyperFrames';
let win;
const running = new Map(); // jobId -> child process
const previews = new Map(); // projectName -> { child, window, url }
let jobSeq = 0;

// ---------- paths ----------
const projectsRoot = () => {
  const dir = path.join(app.getPath('documents'), 'SRK HyperFrames');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};
const unpacked = (p) => p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
function cliPath() {
  const pkg = require.resolve('hyperframes/package.json');
  return path.join(path.dirname(pkg), 'bin', 'hyperframes.mjs');
}
function ffmpegPath() {
  try { return unpacked(require('ffmpeg-static')); } catch { return null; }
}
function ffprobePath() {
  try { return unpacked(require('ffprobe-static').path); } catch { return null; }
}
function childEnv() {
  const env = { ...process.env };
  env.ELECTRON_RUN_AS_NODE = '1';
  env.HYPERFRAMES_NO_TELEMETRY = '1';
  env.HYPERFRAMES_SKIP_SKILLS = '1';
  env.NO_COLOR = '1';
  env.FORCE_COLOR = '0';
  const ff = ffmpegPath();
  const fp = ffprobePath();
  if (ff && fs.existsSync(ff)) {
    env.HYPERFRAMES_FFMPEG_PATH = ff;
    env.PATH = path.dirname(ff) + path.delimiter + (env.PATH || env.Path || '');
  }
  if (fp && fs.existsSync(fp)) {
    env.HYPERFRAMES_FFPROBE_PATH = fp;
    env.PATH = path.dirname(fp) + path.delimiter + env.PATH;
  }
  return env;
}

// ---------- run the HyperFrames engine ----------
const stripAnsi = (s) => s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
function runCli(args, { cwd, jobId, onLine } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath(), ...args], {
      cwd: cwd || projectsRoot(),
      env: childEnv(),
      windowsHide: true,
    });
    if (jobId) running.set(jobId, child);
    let out = '';
    const feed = (buf) => {
      const text = stripAnsi(buf.toString());
      out += text;
      text.split(/\r?\n/).forEach((l) => { if (l.trim()) { onLine && onLine(l); send('log', { jobId, line: l }); } });
    };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => { send('log', { jobId, line: 'Error: ' + e.message }); });
    child.on('close', (code) => {
      if (jobId) running.delete(jobId);
      resolve({ code, out });
    });
  });
}
function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
  else child.kill('SIGTERM');
}
function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// ---------- projects ----------
const safeName = (n) => String(n || '').trim().replace(/[^a-zA-Z0-9-_ ]/g, '').replace(/\s+/g, '-').slice(0, 60);
function listProjects() {
  const root = projectsRoot();
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, 'index.html')))
    .map((d) => {
      const dir = path.join(root, d.name);
      const rdir = path.join(dir, 'renders');
      let renders = [];
      if (fs.existsSync(rdir)) {
        renders = fs.readdirSync(rdir)
          .filter((f) => /\.(mp4|webm|mov|gif)$/i.test(f))
          .map((f) => ({ name: f, path: path.join(rdir, f), time: fs.statSync(path.join(rdir, f)).mtimeMs }))
          .sort((a, b) => b.time - a.time);
      }
      return { name: d.name, dir, modified: fs.statSync(path.join(dir, 'index.html')).mtimeMs, renders };
    })
    .sort((a, b) => b.modified - a.modified);
}

ipcMain.handle('info', () => ({
  root: projectsRoot(),
  version: app.getVersion(),
  engine: require('hyperframes/package.json').version,
  ffmpeg: !!(ffmpegPath() && fs.existsSync(ffmpegPath())),
}));
ipcMain.handle('projects', () => listProjects());

ipcMain.handle('create', async (_e, { name, example, resolution, video }) => {
  const n = safeName(name);
  if (!n) return { ok: false, error: 'Please enter a project name.' };
  if (fs.existsSync(path.join(projectsRoot(), n))) return { ok: false, error: 'A project with this name already exists.' };
  const jobId = 'job' + ++jobSeq;
  const args = ['init', n, '--non-interactive', '--skip-skills'];
  if (video) args.push('--video', video, '--skip-transcribe');
  else args.push('--example', example || 'blank');
  if (resolution && resolution !== 'auto') args.push('--resolution', resolution);
  send('job', { jobId, title: 'Creating “' + n + '”' });
  const r = await runCli(args, { jobId });
  const ok = r.code === 0 && fs.existsSync(path.join(projectsRoot(), n, 'index.html'));
  send('jobdone', { jobId, ok });
  return { ok, name: n, error: ok ? null : 'Could not create the project — see the log.' };
});

ipcMain.handle('render', async (_e, { name, format, quality, fps }) => {
  const dir = path.join(projectsRoot(), name);
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const ext = format === 'gif' ? 'gif' : format === 'webm' ? 'webm' : format === 'mov' ? 'mov' : 'mp4';
  const out = path.join(dir, 'renders', `${name}_${stamp}.${ext}`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const args = ['render', dir, '-o', out, '--format', ext, '--quality', quality || 'looks'];
  if (fps) args.push('--fps', String(fps));
  const jobId = 'job' + ++jobSeq;
  send('job', { jobId, title: 'Rendering “' + name + '” → ' + ext.toUpperCase() });
  const r = await runCli(args, { jobId });
  const ok = r.code === 0 && fs.existsSync(out);
  send('jobdone', { jobId, ok, file: ok ? out : null });
  return { ok, file: ok ? out : null };
});

ipcMain.handle('cancel', (_e, jobId) => { killTree(running.get(jobId)); return true; });

ipcMain.handle('preview', async (_e, name) => {
  const existing = previews.get(name);
  if (existing && existing.window && !existing.window.isDestroyed()) { existing.window.focus(); return { ok: true }; }
  const dir = path.join(projectsRoot(), name);
  const port = 3100 + Math.floor(Math.random() * 800);
  const jobId = 'preview-' + name;
  send('job', { jobId, title: 'Opening studio for “' + name + '”' });
  return await new Promise((resolve) => {
    let opened = false;
    const child = spawn(process.execPath, [cliPath(), 'preview', dir, '--no-open', '--foreground', '--force-new', '--port', String(port)], {
      cwd: dir, env: childEnv(), windowsHide: true,
    });
    const entry = { child, window: null };
    previews.set(name, entry);
    const onData = (buf) => {
      const text = stripAnsi(buf.toString());
      text.split(/\r?\n/).forEach((l) => { if (l.trim()) send('log', { jobId, line: l }); });
      const m = text.match(/Studio\s+(http:\/\/\S+)/);
      if (m && !opened) {
        opened = true;
        const pw = new BrowserWindow({
          width: 1500, height: 920, title: `${APP_NAME} — ${name}`, backgroundColor: '#0b0d12',
          icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
        });
        entry.window = pw;
        pw.loadURL(m[1]);
        pw.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
        pw.on('closed', () => { killTree(child); previews.delete(name); send('jobdone', { jobId, ok: true }); });
        resolve({ ok: true });
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', (code) => {
      previews.delete(name);
      if (!opened) { send('jobdone', { jobId, ok: false }); resolve({ ok: false, error: 'The studio did not start (code ' + code + ').' }); }
    });
    setTimeout(() => { if (!opened) { killTree(child); } }, 120000);
  });
});

ipcMain.handle('setup-browser', async () => {
  const jobId = 'job' + ++jobSeq;
  send('job', { jobId, title: 'Preparing the render browser (one-time download)' });
  const r = await runCli(['browser', 'ensure'], { jobId });
  send('jobdone', { jobId, ok: r.code === 0 });
  return { ok: r.code === 0 };
});
ipcMain.handle('doctor', async () => {
  const jobId = 'job' + ++jobSeq;
  send('job', { jobId, title: 'System check' });
  const r = await runCli(['doctor'], { jobId });
  send('jobdone', { jobId, ok: true });
  return { ok: true, out: r.out };
});

ipcMain.handle('open-path', (_e, p) => shell.openPath(p));
ipcMain.handle('show-item', (_e, p) => shell.showItemInFolder(p));
ipcMain.handle('open-root', () => shell.openPath(projectsRoot()));
ipcMain.handle('edit', (_e, name) => shell.openPath(path.join(projectsRoot(), name, 'index.html')));
ipcMain.handle('delete', async (_e, name) => {
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Cancel', 'Move to Recycle Bin'], defaultId: 0, cancelId: 0,
    message: `Move project “${name}” to the Recycle Bin?`,
  });
  if (response !== 1) return false;
  await shell.trashItem(path.join(projectsRoot(), name));
  return true;
});
ipcMain.handle('pick-video', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose a video to edit', properties: ['openFile'],
    filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'webm', 'mkv', 'm4v'] }],
  });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('import-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose a HyperFrames project folder', properties: ['openDirectory'] });
  if (r.canceled) return { ok: false };
  const src = r.filePaths[0];
  if (!fs.existsSync(path.join(src, 'index.html'))) return { ok: false, error: 'That folder has no index.html.' };
  let dest = path.join(projectsRoot(), safeName(path.basename(src)) || 'imported');
  while (fs.existsSync(dest)) dest += '-copy';
  fs.cpSync(src, dest, { recursive: true, filter: (s) => !s.includes(path.sep + 'node_modules') });
  return { ok: true, name: path.basename(dest) };
});

// ---------- window ----------
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: APP_NAME, submenu: [
      { label: 'Open projects folder', click: () => shell.openPath(projectsRoot()) },
      { type: 'separator' }, { role: 'quit', label: 'Exit' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn', accelerator: 'Ctrl+=' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { label: 'Help', submenu: [
      { label: 'HyperFrames docs', click: () => shell.openExternal('https://hyperframes.heygen.com/introduction') },
      { label: 'SRK HyperFrames on GitHub', click: () => shell.openExternal('https://github.com/rajkumarsurgeon34-droid/SRK-HyperFrames') },
      { label: 'ShazVerse Technologies', click: () => shell.openExternal('https://shazverse.com') },
      { type: 'separator' },
      { label: 'About ' + APP_NAME, click: () => dialog.showMessageBox(win, {
        type: 'info', title: 'About ' + APP_NAME,
        message: `${APP_NAME} v${app.getVersion()}`,
        detail: 'By Dr. M. Rajkumar · ShazVerse Technologies\ncontact@shazverse.com\n\nBuilt on HyperFrames by HeyGen — Apache License 2.0.\nhttps://github.com/heygen-com/hyperframes',
      }) },
    ] },
  ]));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 900, minHeight: 600,
    title: APP_NAME, backgroundColor: '#0b0d12',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { buildMenu(); createWindow(); });
}
app.on('before-quit', () => {
  for (const c of running.values()) killTree(c);
  for (const p of previews.values()) killTree(p.child);
});
app.on('window-all-closed', () => app.quit());
