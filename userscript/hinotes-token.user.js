// ==UserScript==
// @name         HiNotes token grabber
// @namespace    hinotes-exporter
// @version      1.0
// @description  Shows your HiNotes access token (for hinotes_export.py) once you're logged in, so the exporter never needs the Playwright login/CAPTCHA.
// @match        https://hinotes.hidock.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

// How it works: the HiNotes web app sends the token in an `accesstoken` header
// on every /v1/ API call, and returns it from /v1/user/signin. This script
// watches fetch/XHR for either and shows the token in a small panel.

(() => {
  'use strict';

  let current = null;
  let panel = null;
  let hidden = false;

  const found = (token) => {
    if (!token || typeof token !== 'string' || token === current) return;
    current = token;
    hidden = false;
    render();
  };

  const isSignin = (url) => String(url || '').includes('/v1/user/signin');
  const fromSignin = (d) => {
    if (d && d.error === 0 && typeof d.data === 'string') found(d.data);
  };

  // ── fetch ──
  const origFetch = window.fetch;
  window.fetch = async function (input, init) {
    let url = '';
    try {
      url = input instanceof Request ? input.url : String(input);
      const headers = new Headers(
        (init && init.headers) || (input instanceof Request ? input.headers : undefined)
      );
      found(headers.get('accesstoken'));
    } catch (_) { /* ignore */ }
    const res = await origFetch.apply(this, arguments);
    if (isSignin(url)) res.clone().json().then(fromSignin).catch(() => {});
    return res;
  };

  // ── XMLHttpRequest (axios etc.) ──
  const XHR = XMLHttpRequest.prototype;
  const origOpen = XHR.open;
  const origSetHeader = XHR.setRequestHeader;
  const origSend = XHR.send;

  XHR.open = function (method, url) {
    this.__hnUrl = String(url);
    return origOpen.apply(this, arguments);
  };
  XHR.setRequestHeader = function (name, value) {
    if (String(name).toLowerCase() === 'accesstoken') found(value);
    return origSetHeader.apply(this, arguments);
  };
  XHR.send = function () {
    if (isSignin(this.__hnUrl)) {
      this.addEventListener('load', () => {
        try {
          fromSignin(this.responseType === 'json' ? this.response : JSON.parse(this.responseText));
        } catch (_) { /* ignore */ }
      });
    }
    return origSend.apply(this, arguments);
  };

  // ── UI ──
  const saveCommand = (token) => {
    const t = token.replace(/'/g, "''");
    return (
      `New-Item -ItemType Directory -Force "$HOME\\.hinotes_exporter" | Out-Null; ` +
      `@{accesstoken='${t}'} | ConvertTo-Json | ` +
      `Set-Content "$HOME\\.hinotes_exporter\\session.json"`
    );
  };

  const button = (label, onClick) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText =
      'margin:6px 6px 0 0;padding:3px 8px;border:1px solid #555;border-radius:4px;' +
      'background:#2d2d2d;color:#eee;font:inherit;cursor:pointer';
    b.addEventListener('click', onClick);
    return b;
  };

  const copy = async (text, btn) => {
    const label = btn.textContent;
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied ✓';
    } catch (_) {
      btn.textContent = 'Copy failed';
    }
    setTimeout(() => { btn.textContent = label; }, 1500);
  };

  function render() {
    if (!current || hidden) {
      if (panel) panel.style.display = 'none';
      return;
    }
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', render, { once: true });
      return;
    }
    if (!panel) {
      panel = document.createElement('div');
      panel.style.cssText =
        'position:fixed;bottom:16px;right:16px;z-index:2147483647;max-width:420px;' +
        'padding:10px 12px;background:#1e1e1e;color:#eee;border-radius:8px;' +
        'font:12px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.4)';
      document.body.appendChild(panel);
    }
    panel.style.display = 'block';
    panel.replaceChildren();

    const title = document.createElement('div');
    title.textContent = '🔑 HiNotes access token';
    title.style.cssText = 'font-weight:600;margin-bottom:6px';

    const box = document.createElement('code');
    box.textContent = current;
    box.style.cssText =
      'display:block;padding:6px;background:#111;border-radius:4px;' +
      'word-break:break-all;user-select:all;font:11px/1.3 Consolas,monospace';

    const token = current;
    const actions = document.createElement('div');
    actions.append(
      button('Copy token', (e) => copy(token, e.currentTarget)),
      button('Copy PowerShell save cmd', (e) => copy(saveCommand(token), e.currentTarget)),
      button('Hide', () => { hidden = true; render(); })
    );

    panel.append(title, box, actions);
  }
})();
