import { engineLabel, ja } from '../../i18n/ja';
import { loadSettings, saveSettings } from '../../storage/settings-store';
import { deleteWord, loadWords } from '../../storage/words-store';
import { jumpToWord, renderWordList } from '../words/list';
import './popup.css';

const enabledInput = document.querySelector<HTMLInputElement>('#enabled');
const engineNode = document.querySelector<HTMLElement>('#engine');
const countNode = document.querySelector<HTMLElement>('#count');
const wordsNode = document.querySelector<HTMLElement>('#words');
const settingsButton =
  document.querySelector<HTMLButtonElement>('#open-settings');

async function refresh(): Promise<void> {
  const settings = await loadSettings();
  if (enabledInput) enabledInput.checked = settings.enabled;
  if (engineNode)
    engineNode.textContent = `翻訳: ${engineLabel(settings.engine)}`;
  const words = await loadWords();
  if (countNode) countNode.textContent = ja.wordCount(words.length);
  if (!wordsNode) return;
  renderWordList(wordsNode, words, {
    onDelete: (id) => {
      void deleteWord(id).then(() => refresh());
    },
    onJump: (word) => {
      void jumpToWord(word);
    },
  });
}

enabledInput?.addEventListener('change', () => {
  void (async () => {
    const current = await loadSettings();
    await saveSettings({ ...current, enabled: enabledInput.checked });
  })();
});

settingsButton?.addEventListener('click', () => {
  void chrome.runtime.openOptionsPage();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.words || changes.settings)) void refresh();
});

void refresh();
