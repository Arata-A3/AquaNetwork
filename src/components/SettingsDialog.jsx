// 設定の画面: 明るさ・大きな数の表記・進み具合の書き出しと読み込み・最初からやり直す
import { useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { clearSave, exportCode, importCode, saveGame } from '../save.js';

const APPEARANCES = [
  ['auto', 'auto', '端末に合わせる'],
  ['light', 'sun', 'ライト'],
  ['dark', 'moon', 'ダーク'],
];
const NOTATIONS = [
  ['sci', '1.23e7'],
  ['jp', '1230万'],
];

export function SettingsDialog({ dialogRef, appearance, onAppearance, notation, onNotation, getGame, onLoad, notify }) {
  const [importText, setImportText] = useState('');
  const fileRef = useRef(null);

  const exportFile = () => {
    const blob = new Blob([exportCode(getGame())], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `aquanet-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(exportCode(getGame()));
      notify({ icon: 'check', text: 'セーブコードをコピーしました' });
    } catch {
      notify({ text: 'コピーできませんでした', warn: true });
    }
  };
  const importFrom = text => {
    let next;
    try {
      next = importCode(text);
    } catch {
      notify({ text: '読み込めませんでした', warn: true });
      return;
    }
    if (!window.confirm('今の進み具合を、読み込んだものに置き換えますか？')) return;
    onLoad(next);
    saveGame(next);
    setImportText('');
    dialogRef.current?.close();
    notify({ icon: 'check', text: '読み込みました' });
  };
  const importFile = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) importFrom(await file.text());
  };
  const resetGame = async () => {
    if (!window.confirm('最初からやり直しますか？ 今の進み具合と予備は消え、元に戻せません')) return;
    await clearSave();
    window.location.reload();
  };

  return (
    <dialog
      ref={dialogRef}
      className="settings"
      onClick={e => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="settings-head">
        <h2>設定</h2>
        <button type="button" className="icon-btn" aria-label="閉じる" onClick={() => dialogRef.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      <section>
        <h3>明るさ</h3>
        <div className="seg">
          {APPEARANCES.map(([id, icon, label]) => (
            <button type="button" key={id} aria-pressed={appearance === id} onClick={() => onAppearance(id)}>
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>大きな数</h3>
        <div className="seg">
          {NOTATIONS.map(([id, label]) => (
            <button type="button" key={id} aria-pressed={notation === id} onClick={() => onNotation(id)}>
              {label}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>進み具合</h3>
        <div className="save-btns">
          <button type="button" className="plain-btn" onClick={exportFile}>
            <Icon name="download" /> ファイルに書き出す
          </button>
          <button type="button" className="plain-btn" onClick={copyCode}>
            <Icon name="copy" /> セーブコードをコピー
          </button>
        </div>
        <textarea
          className="import-text"
          rows={3}
          placeholder="セーブコードを貼り付け"
          value={importText}
          onChange={e => setImportText(e.target.value)}
        />
        <div className="save-btns">
          <button type="button" className="plain-btn" disabled={!importText.trim()} onClick={() => importFrom(importText)}>
            <Icon name="upload" /> コードを読み込む
          </button>
          <button type="button" className="plain-btn" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" /> ファイルから読み込む
          </button>
          <input ref={fileRef} type="file" accept=".txt,text/plain,application/json" hidden onChange={importFile} />
        </div>
        <button type="button" className="danger-btn" onClick={resetGame}>
          <Icon name="restart" /> 最初からやり直す
        </button>
      </section>
    </dialog>
  );
}
