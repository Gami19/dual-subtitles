import { isRecord } from '../../core/guard';
import { PUNCTUATE_TEST_MESSAGE } from '../../core/messages';
import {
  downloadChromeAiModel,
  readChromeAiAvailability,
} from '../../core/punctuation/chrome-ai';
import type { ChromeAiAvailability } from '../../core/punctuation/select';
import {
  normalizeSettings,
  originPermissionPattern,
} from '../../core/settings';
import type {
  PunctuationProviderId,
  Settings,
  TranslationEngineId,
} from '../../core/types';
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
const translationFontSizeInput = document.querySelector<HTMLInputElement>(
  '#translation-font-size',
);
const translationFontSizeValue = document.querySelector<HTMLOutputElement>(
  '#translation-font-size-value',
);
const sentenceBreaksInput =
  document.querySelector<HTMLInputElement>('#sentence-breaks');
const maxWidthInput = document.querySelector<HTMLInputElement>('#max-width');
const maxWidthValue =
  document.querySelector<HTMLOutputElement>('#max-width-value');
const backgroundOpacityInput = document.querySelector<HTMLInputElement>(
  '#background-opacity',
);
const backgroundOpacityValue = document.querySelector<HTMLOutputElement>(
  '#background-opacity-value',
);
const captionOrderSelect =
  document.querySelector<HTMLSelectElement>('#caption-order');
const deeplKey = document.querySelector<HTMLInputElement>('#deepl-key');
const openaiKey = document.querySelector<HTMLInputElement>('#openai-key');
const openaiModel = document.querySelector<HTMLInputElement>('#openai-model');
const punctuateInput =
  document.querySelector<HTMLInputElement>('#punctuate-asr');
const punctuationProvider = document.querySelector<HTMLSelectElement>(
  '#punctuation-provider',
);
const geminiKey = document.querySelector<HTMLInputElement>('#gemini-key');
const geminiModel = document.querySelector<HTMLInputElement>('#gemini-model');
const compatibleBaseUrl = document.querySelector<HTMLInputElement>(
  '#compatible-base-url',
);
const compatibleModel =
  document.querySelector<HTMLInputElement>('#compatible-model');
const compatibleKey =
  document.querySelector<HTMLInputElement>('#compatible-key');
const chromeAiStatus = document.querySelector<HTMLElement>('#chrome-ai-status');
const chromeAiDownload = document.querySelector<HTMLButtonElement>(
  '#chrome-ai-download',
);
const punctuateTest =
  document.querySelector<HTMLButtonElement>('#punctuate-test');
const punctuateTestResult = document.querySelector<HTMLElement>(
  '#punctuate-test-result',
);
const compatiblePermission = document.querySelector<HTMLButtonElement>(
  '#compatible-permission',
);
const compatiblePermissionStatus = document.querySelector<HTMLElement>(
  '#compatible-permission-status',
);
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
}

function selectedPunctuationProvider(): PunctuationProviderId {
  const value = punctuationProvider?.value;
  if (
    value === 'auto' ||
    value === 'chrome-ai' ||
    value === 'gemini' ||
    value === 'openai' ||
    value === 'openai-compatible'
  ) {
    return value;
  }
  return 'auto';
}

function updatePunctuatePanels(): void {
  const provider = selectedPunctuationProvider();
  const show = (id: string, visible: boolean) => {
    const node = document.getElementById(id);
    if (node) node.hidden = !visible;
  };
  const auto = provider === 'auto';
  show('punctuation-auto-hint', auto);
  show('chrome-ai-panel', auto || provider === 'chrome-ai');
  show('gemini-panel', auto || provider === 'gemini');
  show('openai-punctuate-note', provider === 'openai' || auto);
  show('compatible-panel', auto || provider === 'openai-compatible');
}

function chromeAiLabel(status: ChromeAiAvailability): string {
  if (status === 'available') return ja.chromeAiAvailable;
  if (status === 'downloadable') return ja.chromeAiDownloadable;
  if (status === 'downloading') return ja.chromeAiDownloading;
  if (status === 'missing') return ja.chromeAiMissing;
  return ja.chromeAiUnavailable;
}

async function refreshChromeAiStatus(): Promise<void> {
  const status = await readChromeAiAvailability();
  if (chromeAiStatus) chromeAiStatus.textContent = chromeAiLabel(status);
  if (chromeAiDownload) {
    chromeAiDownload.hidden =
      status !== 'downloadable' && status !== 'downloading';
  }
}

function applyForm(settings: Settings): void {
  if (enabledInput) enabledInput.checked = settings.enabled;
  if (sourceSelect) sourceSelect.value = settings.sourceLang;
  if (targetSelect) targetSelect.value = settings.targetLang;
  if (fontSizeInput) fontSizeInput.value = String(settings.fontSize);
  if (fontSizeValue) fontSizeValue.textContent = String(settings.fontSize);
  if (translationFontSizeInput)
    translationFontSizeInput.value = String(settings.translationFontSize);
  if (translationFontSizeValue)
    translationFontSizeValue.textContent = String(settings.translationFontSize);
  if (sentenceBreaksInput)
    sentenceBreaksInput.checked = settings.sentenceBreaks;
  if (maxWidthInput) maxWidthInput.value = String(settings.maxWidth);
  if (maxWidthValue) maxWidthValue.textContent = String(settings.maxWidth);
  if (backgroundOpacityInput)
    backgroundOpacityInput.value = String(settings.backgroundOpacity);
  if (backgroundOpacityValue)
    backgroundOpacityValue.textContent = String(settings.backgroundOpacity);
  if (captionOrderSelect) captionOrderSelect.value = settings.captionOrder;
  if (deeplKey) deeplKey.value = settings.deeplApiKey;
  if (openaiKey) openaiKey.value = settings.openaiApiKey;
  if (openaiModel) openaiModel.value = settings.openaiModel;
  if (punctuateInput) punctuateInput.checked = settings.punctuateAsr;
  if (punctuationProvider)
    punctuationProvider.value = settings.punctuationProvider;
  if (geminiKey) geminiKey.value = settings.geminiApiKey;
  if (geminiModel) geminiModel.value = settings.geminiModel;
  if (compatibleBaseUrl) compatibleBaseUrl.value = settings.compatibleBaseUrl;
  if (compatibleModel) compatibleModel.value = settings.compatibleModel;
  if (compatibleKey) compatibleKey.value = settings.compatibleApiKey;
  updatePunctuatePanels();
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
    translationFontSize: Number(translationFontSizeInput?.value),
    sentenceBreaks: sentenceBreaksInput?.checked ?? true,
    maxWidth: Number(maxWidthInput?.value),
    backgroundOpacity: Number(backgroundOpacityInput?.value),
    captionOrder: captionOrderSelect?.value,
    engine: selectedEngine(),
    deeplApiKey: deeplKey?.value ?? '',
    openaiApiKey: openaiKey?.value ?? '',
    openaiModel: openaiModel?.value ?? '',
    punctuateAsr: punctuateInput?.checked ?? false,
    punctuationProvider: selectedPunctuationProvider(),
    geminiApiKey: geminiKey?.value ?? '',
    geminiModel: geminiModel?.value ?? '',
    compatibleBaseUrl: compatibleBaseUrl?.value ?? '',
    compatibleModel: compatibleModel?.value ?? '',
    compatibleApiKey: compatibleKey?.value ?? '',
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
translationFontSizeInput?.addEventListener('input', () => {
  if (translationFontSizeValue && translationFontSizeInput)
    translationFontSizeValue.textContent = translationFontSizeInput.value;
});
maxWidthInput?.addEventListener('input', () => {
  if (maxWidthValue && maxWidthInput)
    maxWidthValue.textContent = maxWidthInput.value;
});
backgroundOpacityInput?.addEventListener('input', () => {
  if (backgroundOpacityValue && backgroundOpacityInput)
    backgroundOpacityValue.textContent = backgroundOpacityInput.value;
});

document
  .querySelectorAll<HTMLInputElement>('input[name="engine"]')
  .forEach((input) => {
    input.addEventListener('change', updateEngineHint);
  });
deeplKey?.addEventListener('input', updateEngineHint);
openaiKey?.addEventListener('input', updateEngineHint);
punctuationProvider?.addEventListener('change', updatePunctuatePanels);
chromeAiDownload?.addEventListener('click', () => {
  void (async () => {
    if (chromeAiStatus) chromeAiStatus.textContent = ja.chromeAiDownloading;
    try {
      await downloadChromeAiModel((loaded) => {
        const percent =
          loaded <= 1 ? Math.round(loaded * 100) : Math.round(loaded);
        if (chromeAiStatus)
          chromeAiStatus.textContent = `${ja.chromeAiDownloading} ${percent}%`;
      });
      await refreshChromeAiStatus();
    } catch (error) {
      if (chromeAiStatus) {
        chromeAiStatus.textContent =
          error instanceof Error ? error.message : ja.chromeAiUnavailable;
      }
    }
  })();
});
compatiblePermission?.addEventListener('click', () => {
  void grantCompatibleOrigin();
});
punctuateTest?.addEventListener('click', () => {
  void (async () => {
    if (punctuateTestResult) punctuateTestResult.textContent = 'テスト中…';
    await saveSettings(readForm());
    await grantCompatibleOrigin();
    const response: unknown = await chrome.runtime.sendMessage({
      type: PUNCTUATE_TEST_MESSAGE,
    });
    if (!isRecord(response)) {
      if (punctuateTestResult)
        punctuateTestResult.textContent = 'テストに失敗しました';
      return;
    }
    const provider =
      typeof response.provider === 'string' ? response.provider : '未選択';
    const text = typeof response.text === 'string' ? response.text : '';
    const error = typeof response.error === 'string' ? response.error : '';
    if (punctuateTestResult) {
      punctuateTestResult.textContent =
        response.ok === true
          ? `${provider}: ${text}`
          : `${provider}: ${error || '失敗'}`;
    }
  })();
});

form?.addEventListener('submit', (event) => {
  event.preventDefault();
  void (async () => {
    await saveSettings(readForm());
    await grantCompatibleOrigin();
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

async function grantCompatibleOrigin(): Promise<void> {
  const pattern = originPermissionPattern(compatibleBaseUrl?.value ?? '');
  if (!pattern || !compatiblePermissionStatus) return;
  if (pattern.startsWith('https://generativelanguage.googleapis.com/')) return;
  const granted = await chrome.permissions.contains({ origins: [pattern] });
  if (granted) {
    compatiblePermissionStatus.textContent = '接続は許可済みです';
    return;
  }
  const allowed = await chrome.permissions.request({ origins: [pattern] });
  compatiblePermissionStatus.textContent = allowed
    ? '接続を許可しました'
    : '接続はまだ許可されていません';
}

const versionNode = document.querySelector<HTMLElement>('#extension-version');
if (versionNode) {
  versionNode.textContent = `バージョン ${chrome.runtime.getManifest().version}`;
}

void loadSettings().then((settings) => {
  applyForm(settings);
  void refreshChromeAiStatus();
  return refreshWords();
});
