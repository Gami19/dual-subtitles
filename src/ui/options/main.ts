import { normalizeSettings } from '../../core/settings';
import type { Settings, TranslationEngineId } from '../../core/types';
import { ja, LANGUAGE_OPTIONS } from '../../i18n/ja';
import { loadSettings, saveSettings } from '../../storage/settings-store';
import { clearWords, deleteWord, loadWords } from '../../storage/words-store';
import { jumpToWord, renderWordList } from '../words/list';
import './options.css';

const form = document.querySelector<HTMLFormElement>('#settings-form');
const enabledInput = document.querySelector<HTMLInputElement>('#enabled');
const sourceSelect = document.querySelector<HTMLSelectElement>('#source-lang');
const targetSelect = document.querySelector<HTMLSelectElement>('#target-lang');
const fontSizeInput = document.querySelector<HTMLInputElement>('#font-size');
const fontSizeValue =
  document.querySelector<HTMLOutputElement>('#font-size-value');
const deeplKey = document.querySelector<HTMLInputElement>('#deepl-key');
const openaiKey = document.querySelector<HTMLInputElement>('#openai-key');
const openaiModel = document.querySelector<HTMLInputElement>('#openai-model');
const punctuateInput =
  document.querySelector<HTMLInputElement>('#punctuate-asr');
const engineHint = document.querySelector<HTMLElement>('#engine-hint');
const keyWarning = document.querySelector<HTMLElement>('#key-warning');
const saveStatus = document.querySelector<HTMLElement>('#save-status');
const wordsNode = document.querySelector<HTMLElement>('#words');
const clearButton = document.querySelector<HTMLButtonElement>('#clear-words');

function fillLanguages(select: HTMLSelectElement, includeAuto: boolean): void {
  select.replaceChildren();
  for (const language of LANGUAGE_OPTIONS) {
    if (!includeAuto && language.code === 'auto') continue;
    const option = document.createElement('option');
    option.value = language.code;
    option.textContent = language.label;
    select.append(option);
  }
}

function selectedEngine(): TranslationEngineId {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="engine"]:checked',
  );
  const value = checked?.value;
  if (value === 'deepl' || value === 'openai' || value === 'google')
    return value;
  return 'google';
}

function updateEngineHint(): void {
  const engine = selectedEngine();
  if (engineHint) {
    engineHint.textContent =
      engine === 'google'
        ? ja.googleHint
        : engine === 'deepl'
          ? '無料枠のキーは末尾が :fx です。その場合は api-free.deepl.com を使います。'
          : '字幕と単語の意味を、指定したモデルへのチャット入力として送ります。';
  }
  const missing =
    (engine === 'deepl' && !deeplKey?.value.trim()) ||
    (engine === 'openai' && !openaiKey?.value.trim());
  if (keyWarning) keyWarning.textContent = missing ? ja.missingKey : '';
  updatePunctuateAvailability();
}

function updatePunctuateAvailability(): void {
  const available = Boolean(openaiKey?.value.trim());
  if (!punctuateInput) return;
  punctuateInput.disabled = !available;
  if (!available) punctuateInput.checked = false;
}

function applyForm(settings: Settings): void {
  if (enabledInput) enabledInput.checked = settings.enabled;
  if (sourceSelect) sourceSelect.value = settings.sourceLang;
  if (targetSelect) targetSelect.value = settings.targetLang;
  if (fontSizeInput) fontSizeInput.value = String(settings.fontSize);
  if (fontSizeValue) fontSizeValue.textContent = String(settings.fontSize);
  if (deeplKey) deeplKey.value = settings.deeplApiKey;
  if (openaiKey) openaiKey.value = settings.openaiApiKey;
  if (openaiModel) openaiModel.value = settings.openaiModel;
  if (punctuateInput) punctuateInput.checked = settings.punctuateAsr;
  const radio = document.querySelector<HTMLInputElement>(
    `input[name="engine"][value="${settings.engine}"]`,
  );
  if (radio) radio.checked = true;
  updateEngineHint();
}

function readForm(): Settings {
  return normalizeSettings({
    enabled: enabledInput?.checked ?? true,
    sourceLang: sourceSelect?.value,
    targetLang: targetSelect?.value,
    fontSize: Number(fontSizeInput?.value),
    engine: selectedEngine(),
    deeplApiKey: deeplKey?.value ?? '',
    openaiApiKey: openaiKey?.value ?? '',
    openaiModel: openaiModel?.value ?? '',
    punctuateAsr: punctuateInput?.checked ?? false,
  });
}

async function refreshWords(): Promise<void> {
  if (!wordsNode) return;
  const words = await loadWords();
  renderWordList(wordsNode, words, {
    onDelete: (id) => {
      void deleteWord(id).then(() => refreshWords());
    },
    onJump: (word) => {
      void jumpToWord(word);
    },
  });
}

if (sourceSelect) fillLanguages(sourceSelect, true);
if (targetSelect) fillLanguages(targetSelect, false);

fontSizeInput?.addEventListener('input', () => {
  if (fontSizeValue && fontSizeInput)
    fontSizeValue.textContent = fontSizeInput.value;
});

document
  .querySelectorAll<HTMLInputElement>('input[name="engine"]')
  .forEach((input) => {
    input.addEventListener('change', updateEngineHint);
  });
deeplKey?.addEventListener('input', updateEngineHint);
openaiKey?.addEventListener('input', updateEngineHint);
punctuateInput?.addEventListener('change', updatePunctuateAvailability);

form?.addEventListener('submit', (event) => {
  event.preventDefault();
  void (async () => {
    await saveSettings(readForm());
    if (saveStatus) saveStatus.textContent = ja.savedSettings;
    window.setTimeout(() => {
      if (saveStatus) saveStatus.textContent = '';
    }, 1800);
  })();
});

clearButton?.addEventListener('click', () => {
  if (!window.confirm(ja.confirmClearWords)) return;
  void clearWords().then(() => refreshWords());
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.words) void refreshWords();
});

void loadSettings().then((settings) => {
  applyForm(settings);
  return refreshWords();
});
