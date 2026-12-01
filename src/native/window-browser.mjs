// SPDX-License-Identifier: MPL-2.0
// Browser substitutes for the application's modal OS interfaces.
import { NativeConfiguration } from './config.mjs';
import { NativeFESConfiguration } from './fes-config.mjs';
import { nativeDataString } from './data-text.mjs';
const STYLE_ID = 'catsystem2-native-window-style',
  OVERLAY_CSS = `
.native-window-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  box-sizing: border-box;
  background: rgba(7, 10, 18, 0.52);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  font-family: "Noto Sans SC", "Noto Sans JP", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.native-window {
  position: static;
  margin: 0;
  padding: 0;
  width: min(440px, 100%);
  max-height: calc(100% - 24px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
  background: linear-gradient(180deg, rgba(28, 34, 48, 0.98) 0%, rgba(18, 22, 32, 0.98) 100%);
  color: #edf2f9;
  box-shadow: 0 24px 56px rgba(0, 0, 0, 0.56), 0 1px 0 rgba(255, 255, 255, 0.06) inset;
  box-sizing: border-box;
}
.native-window > h2 {
  margin: 0;
  padding: 16px 20px 13px;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
  color: #f8fafc;
  border-bottom: 1px solid rgba(255, 255, 255, 0.09);
  letter-spacing: 0.01em;
}
.native-window-body {
  padding: 16px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 14px;
  line-height: 1.55;
  color: #d6dfec;
}
.native-window-body p {
  margin: 0;
}
.native-window-body [role="alert"] {
  color: #fca5a5;
  font-size: 13px;
}
.native-window-body [role="alert"]:empty {
  display: none;
}
.native-window-body input[type="text"],
.native-window-body input[type="number"],
.native-window-body select {
  width: 100%;
  box-sizing: border-box;
  padding: 10px 12px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 9px;
  background: rgba(9, 12, 20, 0.85);
  color: #f8fafc;
  font-size: 15px;
  line-height: 1.4;
  font-family: inherit;
  outline: none;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
.native-window-body input[type="text"]:focus,
.native-window-body input[type="number"]:focus,
.native-window-body select:focus {
  border-color: #60a5fa;
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.24);
}
.native-window-body fieldset {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.native-window-body legend {
  padding: 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: #94a3b8;
}
.native-window-body .native-setting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.native-window-body .native-setting input[type="text"],
.native-window-body .native-setting input[type="number"],
.native-window-body .native-setting select {
  width: 160px;
  padding: 6px 9px;
  font-size: 13px;
}
.native-window-body .native-file {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}
.native-window-body .native-file span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.native-window-body dl {
  margin: 0;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 14px;
}
.native-window-body dt {
  color: #94a3b8;
  font-weight: 600;
}
.native-window-body dd {
  margin: 0;
  color: #f1f5f9;
}
.native-window-buttons {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 20px 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(11, 14, 22, 0.35);
}
.native-window-buttons button,
.native-window-body button {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 9px;
  padding: 8px 18px;
  min-width: 84px;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  font-family: inherit;
  cursor: pointer;
  color: #e2e8f0;
  background: rgba(255, 255, 255, 0.08);
  transition: background-color 140ms ease, border-color 140ms ease, transform 80ms ease;
}
.native-window-buttons button:hover,
.native-window-body button:hover {
  background: rgba(255, 255, 255, 0.15);
  border-color: rgba(255, 255, 255, 0.26);
}
.native-window-buttons button:active,
.native-window-body button:active {
  transform: translateY(1px);
}
.native-window-buttons button:focus-visible,
.native-window-body button:focus-visible {
  outline: 2px solid #60a5fa;
  outline-offset: 2px;
}
.native-window-buttons button[data-primary="true"] {
  border-color: rgba(96, 165, 250, 0.72);
  background: linear-gradient(180deg, #3b82f6 0%, #2563eb 100%);
  color: #ffffff;
}
.native-window-buttons button[data-primary="true"]:hover {
  background: linear-gradient(180deg, #60a5fa 0%, #3b82f6 100%);
}
`,
  makeElement = (doc, tag, text) => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  },
  ensureOverlayStyle = (doc) => {
    if (!doc?.head || typeof doc.getElementById !== 'function' || doc.getElementById(STYLE_ID))
      return;
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = OVERLAY_CSS;
    doc.head.append(style);
  },
  fields = [
    [
      'Message',
      [
        ['messpd', 'Text speed'],
        ['autospd', 'Automatic timing preset'],
        ['autoind', 'Automatic timing indicator', 'check'],
        ['autospd_b', 'Automatic delay'],
        ['autospd_c', 'Delay per character'],
        ['stillread', 'Remember read text', 'check'],
        ['contauto', 'Keep automatic mode', 'check'],
        ['waitpcm', 'Wait for voice', 'check'],
        ['fullskip', 'Skip unread text', 'check'],
        ['enable_readcol', 'Highlight read text', 'check'],
        ['readcol', 'Read text color', 'color'],
        ['skip_speed', 'Skip speed'],
        ['contskip', 'Keep skip mode', 'check'],
        ['strscroll', 'Scroll messages', 'check'],
        ['ctrlmode', 'Control key mode'],
        ['autoleft', 'Left click stops automatic mode', 'check'],
        ['enable_readselcol', 'Highlight read choices', 'check'],
      ],
    ],
    [
      'Audio',
      [
        ['vol_master', 'Master volume'],
        ['vol_bgm', 'Music volume'],
        ['vol_se', 'Effects volume'],
        ['vol_voice', 'Voice volume'],
        ['vol_play', 'Playback volume'],
        ['mute_master', 'Mute audio output', 'check'],
        ['mute_bgm', 'Mute music', 'check'],
        ['mute_se', 'Mute effects', 'check'],
        ['mute_voice', 'Mute voice', 'check'],
        ['mute_play', 'Mute playback', 'check'],
        ['contvoice', 'Continue voice between messages', 'check'],
      ],
    ],
    [
      'Effects',
      [
        ['effspd', 'Effect speed'],
        ['effcut', 'Skip effects', 'check'],
        ['autocur', 'Move pointer automatically', 'check'],
        ['autodel', 'Hide pointer automatically', 'check'],
        ['dorama', 'Dramatic effects', 'check'],
        ['motcut', 'Skip motions', 'check'],
        ['enable_sceneanm', 'Scene animation', 'check'],
      ],
    ],
    ['Input', [['enable_joypad', 'Enable gamepad', 'check', 'key.enableJoypad']]],
    [
      'Window',
      [
        ['wndcolor', 'Window color', 'color'],
        ['dragwnd', 'Allow window dragging', 'check'],
        ['wndframe', 'Show window frame', 'check'],
        ['activewindow', 'Active window behavior'],
        ['screen', 'Fullscreen', 'check'],
      ],
    ],
    [
      'Text and language',
      [
        ['font', 'Text font', 'text'],
        ['ruby', 'Ruby font', 'text'],
        ['fontweight', 'Font weight'],
        ['fontprop', 'Proportional font', 'check'],
        ['fontfix', 'Fixed font size', 'check'],
        ['lang_ui', 'Interface language', 'language'],
        ['lang_text_main', 'Main text language', 'language'],
        ['lang_text_sub', 'Secondary text language', 'language'],
      ],
    ],
  ];
export class BrowserNativeWindow {
  #exiting = false;

  constructor(engine) {
    this.engine = engine;
    this.dialog = null;
    this.dialogOwner = null;
  }
  document() {
    return this.engine?.canvas?.ownerDocument ?? document;
  }
  mountPoint(doc) {
    const parent = this.engine?.canvas?.parentElement;
    return parent && parent.ownerDocument === doc ? parent : doc.body;
  }
  async show(
    title,
    build,
    {
      confirm = false,
      closeLabel = confirm ? 'Cancel' : 'Close',
      focusFirst = false,
      dismiss = true,
      owner = null,
    } = {},
  ) {
    if (this.#exiting) return false;
    if (this.dialog) throw new Error('A native window dialog is already open');
    const doc = this.document(),
      mount = this.mountPoint(doc),
      element = (tag, text) => makeElement(doc, tag, text);
    ensureOverlayStyle(doc);
    const overlay = element('div'),
      dialog = element('dialog'),
      heading = element('h2', title),
      body = element('div'),
      buttons = element('div'),
      close = element('button', closeLabel);
    overlay.className = 'native-window-overlay';
    dialog.className = 'native-window';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    body.className = 'native-window-body';
    buttons.className = 'native-window-buttons';
    close.type = 'button';
    dialog.append(heading, body, buttons);
    buttons.append(close);
    overlay.append(dialog);
    mount.append(overlay);
    this.dialog = dialog;
    this.dialogOwner = owner;
    let answer = false,
      focusTarget = null,
      settled = false,
      settle;
    const result = new Promise((resolve) => {
      settle = resolve;
    });
    const finishDialog = (value) => {
      if (settled) return;
      answer = value;
      if (dialog.open) {
        if (typeof dialog.close === 'function') dialog.close();
        else {
          dialog.open = false;
          dialog.dispatchEvent(new Event('close'));
        }
      } else dialog.dispatchEvent(new Event('close'));
    };
    this.cancel = () => finishDialog(false);
    close.onclick = this.cancel;
    const stopEvent = (event) => {
      event.stopPropagation();
      if ((event.type === 'pointerdown' || event.type === 'mousedown') && event.target === overlay)
        event.preventDefault();
    };
    for (const type of [
      'keydown',
      'keyup',
      'mousedown',
      'pointerdown',
      'pointerup',
      'pointermove',
      'wheel',
    ])
      overlay.addEventListener(type, stopEvent);
    const onDocumentKey = (event) => {
      if (event.type === 'keydown' && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (dismiss) this.cancel?.();
        return;
      }
      if (
        event.key !== 'F12' &&
        event.code !== 'F12' &&
        typeof overlay.contains === 'function' &&
        !overlay.contains(event.target)
      )
        event.stopPropagation();
    };
    const cleanup = () => {
      if (typeof doc.removeEventListener === 'function') {
        doc.removeEventListener('keydown', onDocumentKey, true);
        doc.removeEventListener('keyup', onDocumentKey, true);
      }
      this.dialog = null;
      this.dialogOwner = null;
      this.cancel = null;
      overlay.remove();
    };
    dialog.addEventListener('cancel', (event) => {
      if (!dismiss) event.preventDefault();
      else answer = false;
    });
    dialog.addEventListener(
      'close',
      () => {
        if (settled) return;
        settled = true;
        cleanup();
        settle(answer);
      },
      { once: true },
    );
    try {
      await build(body, buttons, (value) => finishDialog(value), {
        element,
        focus: (node) => {
          focusTarget = node;
        },
      });
      if (this.dialog !== dialog) return await result;
      const primary = buttons.firstElementChild;
      if (primary && (primary !== close || !dismiss || buttons.children.length === 1))
        primary.setAttribute('data-primary', 'true');
      if (typeof dialog.show === 'function') dialog.show();
      else dialog.open = true;
      if (typeof doc.addEventListener === 'function') {
        doc.addEventListener('keydown', onDocumentKey, true);
        doc.addEventListener('keyup', onDocumentKey, true);
      }
      const target = focusTarget ?? (focusFirst ? buttons.firstElementChild : close);
      const applyFocus = () => {
        if (this.dialog !== dialog || !target) return;
        target.focus?.({ preventScroll: true });
        target.select?.();
      };
      applyFocus();
      if (typeof doc.defaultView?.requestAnimationFrame === 'function')
        doc.defaultView.requestAnimationFrame(() => {
          if (this.dialog === dialog && doc.activeElement !== target) applyFocus();
        });
      return await result;
    } catch (error) {
      cleanup();
      throw error;
    }
  }
  confirm({ caption, message }) {
    return this.show(
      caption,
      (body, buttons, finish, { element }) => {
        body.append(element('p', message));
        const yes = element('button', 'Yes');
        yes.type = 'button';
        yes.onclick = () => finish(true);
        buttons.prepend(yes);
      },
      { confirm: true },
    );
  }
  async files(world) {
    const storage = world.storage;
    if (!storage.store?.records)
      throw new Error('Browser save directory requires persistent game storage');
    return this.show('Game save files', (body, _buttons, _finish, { element }) => {
      const list = element('div'),
        upload = element('input'),
        refresh = () => {
          list.replaceChildren();
          const records = Array.from(
            storage.savedEntries?.() ?? storage.store.records,
            ([, record]) => record,
          ).sort((a, b) => String(a.slot).localeCompare(String(b.slot)));
          if (!records.length) list.append(element('p', 'No save files yet.'));
          for (const record of records) {
            const row = element('div'),
              download = element('button', 'Download'),
              remove = element('button', 'Delete');
            download.type = 'button';
            remove.type = 'button';
            row.className = 'native-file';
            row.append(
              element(
                'span',
                `${record.slot} · ${record.data.bytes.length.toLocaleString()} bytes`,
              ),
              download,
              remove,
            );
            download.onclick = () => {
              const url = URL.createObjectURL(new Blob([record.data.bytes])),
                link = element('a');
              link.href = url;
              link.download = String(record.slot).split('/').at(-1);
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            };
            remove.onclick = async () => {
              if (window.confirm(`Delete ${record.slot}?`)) {
                await storage.remove(record.slot);
                refresh();
              }
            };
            list.append(row);
          }
        };
      upload.type = 'file';
      upload.setAttribute('aria-label', 'Import a game save file');
      upload.onchange = async () => {
        const file = upload.files[0];
        if (!file) return;
        if (file.size > 128 * 1024 * 1024)
          throw new Error('Imported game file exceeds the storage limit');
        const exists = storage.hasSaved?.(file.name) ?? storage.store.get(file.name);
        if (exists && !window.confirm(`Replace ${file.name}?`)) return;
        await storage.write(file.name, new Uint8Array(await file.arrayBuffer()));
        refresh();
        upload.value = '';
      };
      body.append(list, element('label', 'Import a game save file'), upload);
      refresh();
    });
  }
  configuration(world, system = false, volume = false, owner = null) {
    const controls = [],
      config = world.configuration,
      service = world.fesConfiguration;
    return this.show(
      volume ? 'Audio output' : system ? 'System configuration' : 'Game configuration',
      (body, buttons, finish, { element }) => {
        const dialog = this.dialog,
          error = element('p');
        error.setAttribute('role', 'alert');
        for (const [title, items] of fields) {
          if (volume && title !== 'Audio') continue;
          if (!system && !volume && title === 'Text and language') continue;
          const group = element('fieldset');
          group.append(element('legend', title));
          for (const [name, label, kind = 'number', field] of items) {
            if (field ? !system : !service.recognized(name)) continue;
            if (
              system &&
              title === 'Audio' &&
              world.soundConfiguration?.master &&
              name !== 'mute_master'
            )
              continue;
            const row = element('label'),
              input = element(kind === 'language' ? 'select' : 'input'),
              value = field ? config.getField(field) : service.get(name);
            row.className = 'native-setting';
            row.append(element('span', label), input);
            input.name = name;
            if (kind === 'language') {
              if (name === 'lang_text_sub') {
                const option = element('option', 'Off');
                option.value = '4294967295';
                input.append(option);
              }
              for (const [index, language] of (config.language?.entries ?? []).entries()) {
                const option = element(
                  'option',
                  language.name || language.prefix || String(index + 1),
                );
                option.value = String(index);
                input.append(option);
              }
              input.value = String(value);
            } else if (kind === 'check') {
              input.type = 'checkbox';
              input.checked = Boolean(value);
            } else if (kind === 'color') {
              input.type = 'color';
              input.value = '#' + (value & 0xffffff).toString(16).padStart(6, '0');
            } else {
              input.type = kind === 'text' ? 'text' : 'number';
              input.value = String(value ?? '');
              if (kind === 'number') {
                input.min = '0';
                input.max =
                  name === 'autospd' ? '31' : name.startsWith('vol_') ? '100' : '4294967295';
                input.step = '1';
              }
            }
            group.append(row);
            controls.push({ name, input, kind, field, previous: value });
          }
          if (group.children.length > 1) body.append(group);
        }
        body.append(error);
        const apply = element('button', 'Apply');
        apply.type = 'button';
        buttons.prepend(apply);
        apply.onclick = async () => {
          error.textContent = '';
          try {
            const pending = [],
              copy = new NativeConfiguration({ profile: config.profile });
            copy.restore(structuredClone(config.snapshot()));
            const draft = new NativeFESConfiguration({
              configuration: copy,
              languages: () => copy.language?.entries ?? [],
              emit: (event) => pending.push(event),
            });
            for (const { name, input, kind, field, previous } of controls) {
              if (!input.checkValidity()) {
                input.reportValidity();
                return;
              }
              const value =
                kind === 'text'
                  ? input.value
                  : kind === 'check'
                    ? Number(input.checked)
                    : kind === 'color'
                      ? ((previous & 0xff000000) | parseInt(input.value.slice(1), 16)) >>> 0
                      : Number(input.value);
              if (kind !== 'text' && (!Number.isInteger(value) || value < 0 || value > 0xffffffff))
                throw new Error(
                  'Choose a valid value for ' + input.previousElementSibling.textContent,
                );
              if (field) {
                if (value !== Number(Boolean(previous))) copy.setField(field, value);
              } else if (value !== previous) await draft.set(name, value);
            }
            if (this.dialog !== dialog) return;
            config.restore(copy.snapshot());
            for (const event of pending) await service.emit?.(event);
            config.deriveVolumes();
            world.audio?.refresh?.();
            world.markConfigurationDirty();
            await world.flushConfiguration();
            finish(true);
          } catch (reason) {
            error.textContent = reason.message;
          }
        };
      },
      { owner },
    );
  }
  async messageBox({ caption, message, buttons = 0, owner = null }) {
    if (![0, 1, 4].includes(buttons)) throw new Error('Unreviewed FES message box button flags');
    const yesNo = buttons === 4,
      accepted = await this.show(
        caption,
        (body, actions, finish, { element }) => {
          const label = element('p', message);
          label.style.whiteSpace = 'pre-wrap';
          body.append(label);
          if (buttons) {
            const accept = element('button', yesNo ? 'Yes' : 'OK');
            accept.type = 'button';
            accept.onclick = () => finish(true);
            actions.prepend(accept);
          }
        },
        {
          closeLabel: yesNo ? 'No' : buttons ? 'Cancel' : 'OK',
          focusFirst: true,
          dismiss: !yesNo,
          owner,
        },
      );
    return yesNo ? (accepted ? 6 : 7) : !buttons || accepted ? 1 : 2;
  }
  async inputText({
    caption = '',
    defaultText = '',
    maxLength = 128,
    allowCancel = true,
    owner = null,
  }) {
    const initial = String(defaultText ?? '');
    const result = await this.show(
      caption || 'Input',
      (body, actions, finish, { element, focus }) => {
        const input = element('input');
        input.type = 'text';
        input.value = initial;
        if (Number.isInteger(maxLength) && maxLength > 0) input.maxLength = maxLength;
        input.onkeydown = (event) => {
          if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            finish(input.value);
          }
        };
        body.append(input);
        focus(input);
        if (allowCancel) {
          const accept = element('button', 'OK');
          accept.type = 'button';
          accept.onclick = () => finish(input.value);
          actions.prepend(accept);
        } else {
          actions.firstElementChild.onclick = () => finish(input.value);
        }
      },
      {
        closeLabel: allowCancel ? 'Cancel' : 'OK',
        focusFirst: true,
        dismiss: allowCancel,
        owner,
      },
    );
    return typeof result === 'string' ? result : null;
  }
  externalOpen(action) {
    if (this.#exiting) return 5;
    const bytes = action.type === 'fes-open-site' ? action.bytes : action.file;
    if (!(bytes instanceof Uint8Array)) throw new TypeError('External open requires narrow bytes');
    if (action.type === 'script-shell-open') {
      if (action.operation !== 'open' || action.show !== 5)
        throw new Error('Unsupported native external open operation');
      for (const value of [action.parameters, action.directory]) {
        if (!(value instanceof Uint8Array))
          throw new TypeError('External open parameters and directory require narrow bytes');
        if (nativeDataString(value).length) return 31;
      }
    }
    let url;
    try {
      url = new URL(new TextDecoder('shift_jis').decode(nativeDataString(bytes)));
    } catch {
      return 31;
    }
    if (!['http:', 'https:'].includes(url.protocol)) return 31;
    if (typeof globalThis.window?.open !== 'function') return 31;
    let opened;
    try {
      // Keep the initial same-origin handle so a blocked popup is observable.
      // Detach its opener before the requested document can begin loading.
      opened = window.open('about:blank', '_blank');
      if (!opened) return 5;
      opened.opener = null;
      opened.location.replace(url.href);
      return 33;
    } catch {
      opened?.close();
      return 5;
    }
  }
  async perform(action, world) {
    if (
      ['fes-configuration', 'fes-message-box', 'fes-input-text', 'fes-open-site'].includes(
        action.type,
      ) &&
      action.owner != null
    ) {
      const owner = world.objects.objects.get(action.owner);
      if (!owner || owner.state === 'releasing')
        return action.type === 'fes-open-site'
          ? 5
          : action.type === 'fes-input-text'
            ? null
            : false;
    }
    switch (action.type) {
      case 'script-shell-open':
      case 'fes-open-site':
        return this.externalOpen(action);
      case 'confirm-title':
      case 'confirm-close':
        return this.confirm(action);
      case 'script-message-box':
      case 'fes-message-box':
        return this.messageBox(action);
      case 'fes-input-text':
        return this.inputText(action);
      case 'save-directory':
        return this.files(world);
      case 'fes-configuration':
        return this.configuration(world, true, false, action.owner);
      case 'fes-owner-close':
        return this.close(action.owner);
      case 'game-configuration':
        return this.configuration(world);
      case 'system-configuration':
        return this.configuration(world, true);
      case 'volume':
        return this.configuration(world, false, true);
      case 'version':
      case 'system-information':
        return this.show(
          action.type === 'version' ? 'CatSystem2 Web' : 'System information',
          (body, _buttons, _finish, { element }) => {
            const entries =
              action.type === 'version'
                ? [
                    ['Game', world.game.title || 'CatSystem2 game'],
                    ['Engine', world.profile],
                    ['Player', 'CatSystem2 Web'],
                  ]
                : [
                    [
                      'Resolution',
                      `${world.configuration.screen.currentWidth} × ${world.configuration.screen.currentHeight}`,
                    ],
                    ['Game resources', String(world.game.index?.size ?? 0)],
                    ['Audio', world.audio?.context?.state ?? 'Unavailable'],
                    ['Graphics', 'WebGL 2 / Canvas 2D'],
                  ];
            const list = element('dl');
            for (const [label, value] of entries)
              list.append(element('dt', label), element('dd', value));
            body.append(list);
          },
        );
      case 'configuration-tool':
        return this.show('External configuration tool', (body, _buttons, _finish, { element }) => {
          body.append(
            element(
              'p',
              'The configured tool requires Windows. Use System configuration to adjust this browser player.',
            ),
          );
        });
      case 'minimize':
        return this.show('Game paused', (body, buttons, finish, { element }) => {
          body.append(element('p', 'Resume when you are ready.'));
          buttons.firstChild.textContent = 'Resume';
          buttons.firstChild.onclick = () => finish(true);
        });
      case 'hide':
        this.engine.canvas.hidden = true;
        return;
      case 'close':
        return;
      default:
        throw new Error(`Unknown browser window action ${action.type}`);
    }
  }
  close(owner = null) {
    if (owner !== null && this.dialogOwner !== owner) return false;
    this.cancel?.();
    return true;
  }
  cancelForExit() {
    this.#exiting = true;
    this.close();
  }
}
