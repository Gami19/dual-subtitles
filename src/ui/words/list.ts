import { formatTimestamp } from '../../core/time';
import type { SavedWord } from '../../core/types';
import { ja } from '../../i18n/ja';
import { watchUrlAt } from '../../platforms/youtube/url';

export function renderWordList(
  container: HTMLElement,
  words: readonly SavedWord[],
  handlers: {
    onDelete: (id: string) => void;
    onJump: (word: SavedWord) => void;
  },
): void {
  container.replaceChildren();
  if (words.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = ja.emptyWords;
    container.append(empty);
    return;
  }

  for (const word of words) {
    const card = document.createElement('article');
    card.className = 'word-card';
    card.dataset.testid = 'saved-word';

    const header = document.createElement('header');
    const term = document.createElement('strong');
    term.className = 'term';
    term.textContent = word.word;
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = formatTimestamp(word.timestampSec);
    header.append(term, time);

    const meaning = document.createElement('p');
    meaning.className = 'meaning';
    meaning.textContent = word.meaning;

    const sentence = document.createElement('p');
    sentence.className = 'sentence';
    sentence.textContent = word.sentence;
    sentence.title = word.sentence;

    const sentenceTr = document.createElement('p');
    sentenceTr.className = 'sentence-tr';
    sentenceTr.textContent = word.sentenceTranslation;
    sentenceTr.title = word.sentenceTranslation;

    const actions = document.createElement('div');
    actions.className = 'card-actions';
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.textContent = ja.jumpToWord;
    jump.addEventListener('click', () => handlers.onJump(word));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.textContent = ja.deleteWord;
    remove.addEventListener('click', () => handlers.onDelete(word.id));
    actions.append(jump, remove);

    card.append(header, meaning, sentence, sentenceTr, actions);
    container.append(card);
  }
}

export async function jumpToWord(word: SavedWord): Promise<void> {
  const url = watchUrlAt(word.videoId, word.timestampSec);
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (
    tab?.id != null &&
    typeof tab.url === 'string' &&
    tab.url.includes('youtube.com/watch')
  ) {
    await chrome.tabs.update(tab.id, { url });
    return;
  }
  await chrome.tabs.create({ url });
}
