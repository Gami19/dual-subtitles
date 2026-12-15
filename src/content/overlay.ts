import { splitCueText } from '../core/captions/segment';
import { normalizeLookupWord, tokenize } from '../core/captions/tokenize';
import type { Cue } from '../core/types';
import { ja } from '../i18n/ja';
import overlayCss from './overlay.css?inline';

export interface WordSavePayload {
  word: string;
  meaning: string;
  sentence: string;
  sentenceTranslation: string;
}

export interface SubtitleStyle {
  sourceLang: string;
  targetLang: string;
  sourceFontSize: number;
  targetFontSize: number;
  maxWidth: number;
  backgroundOpacity: number;
  sentenceBreaks: boolean;
  sourceFirst: boolean;
}

export interface OverlayHandlers {
  onPause: () => void;
  onResume: () => void;
  onLookup: (word: string, sentence: string) => Promise<string>;
  onSave: (payload: WordSavePayload) => Promise<void>;
}

interface PopupState {
  word: string;
  sentence: string;
  sentenceTranslation: string;
  meaning: string;
  token: number;
}

export class SubtitleOverlay {
  private host: HTMLDivElement | null = null;
  private original: HTMLDivElement | null = null;
  private translation: HTMLDivElement | null = null;
  private status: HTMLDivElement | null = null;
  private notice: HTMLDivElement | null = null;
  private popup: HTMLDivElement | null = null;
  private popupWord: HTMLElement | null = null;
  private popupMeaning: HTMLElement | null = null;
  private popupSentence: HTMLElement | null = null;
  private popupSentenceTr: HTMLElement | null = null;
  private saveButton: HTMLButtonElement | null = null;
  private sourceLang = 'en';
  private sentenceBreaks = true;
  private subs: HTMLDivElement | null = null;
  private renderedTranslation = '';
  private statusMessage: string | null = null;
  private noticeMessage: string | null = null;
  private adMode = false;
  private renderedCueId: string | null = null;
  private activeTranslation: string | null = null;
  private popupState: PopupState | null = null;
  private popupToken = 0;
  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') this.closePopup();
  };
  private readonly onPointerDown = (event: Event) => {
    if (!this.popup || this.popup.hidden) return;
    const path = event.composedPath();
    if (path.includes(this.popup)) return;
    if (
      path.some(
        (node) =>
          node instanceof HTMLElement && node.classList.contains('word'),
      )
    )
      return;
    this.closePopup();
  };

  constructor(private readonly handlers: OverlayHandlers) {}

  mount(container: HTMLElement, style: SubtitleStyle): void {
    this.unmount();
    const host = document.createElement('div');
    host.id = 'dualsubs-root';
    host.dataset.testid = 'dualsubs-root';
    const shadow = host.attachShadow({ mode: 'open' });
    const sheet = document.createElement('style');
    sheet.textContent = overlayCss;

    const subs = document.createElement('div');
    subs.className = 'subs';
    const original = document.createElement('div');
    original.className = 'line original';
    original.dataset.testid = 'dualsubs-original';
    const translation = document.createElement('div');
    translation.className = 'line translation';
    translation.dataset.testid = 'dualsubs-translation';
    translation.setAttribute('aria-live', 'polite');
    const notice = document.createElement('div');
    notice.className = 'line notice';
    notice.dataset.testid = 'dualsubs-notice';
    notice.hidden = true;
    const status = document.createElement('div');
    status.className = 'line status';
    status.dataset.testid = 'dualsubs-status';
    status.hidden = true;
    subs.append(notice, original, translation, status);

    const popup = this.buildPopup();
    shadow.append(sheet, subs, popup);
    container.append(host);

    this.host = host;
    this.subs = subs;
    this.original = original;
    this.translation = translation;
    this.status = status;
    this.notice = notice;
    this.applyStyle(style);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('pointerdown', this.onPointerDown, true);
    this.renderVisibility();
  }

  applyStyle(style: SubtitleStyle): void {
    this.sourceLang = style.sourceLang;
    this.sentenceBreaks = style.sentenceBreaks;
    const alpha = Math.min(
      0.92,
      Math.max(0.4, 1 - style.backgroundOpacity / 100),
    );
    this.host?.style.setProperty(
      '--dualsubs-font',
      `${style.sourceFontSize}px`,
    );
    this.host?.style.setProperty(
      '--dualsubs-font-tr',
      `${style.targetFontSize}px`,
    );
    this.host?.style.setProperty('--dualsubs-max-width', `${style.maxWidth}%`);
    this.host?.style.setProperty('--dualsubs-bg-alpha', alpha.toFixed(2));
    this.subs?.classList.toggle('target-first', !style.sourceFirst);
    if (this.original) this.original.lang = style.sourceLang || 'en';
    if (this.translation) this.translation.lang = style.targetLang || 'ja';
    this.renderedCueId = null;
    this.renderedTranslation = '';
  }

  unmount(): void {
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('pointerdown', this.onPointerDown, true);
    this.host?.remove();
    this.host = null;
    this.subs = null;
    this.original = null;
    this.translation = null;
    this.status = null;
    this.notice = null;
    this.popup = null;
    this.popupState = null;
    this.renderedCueId = null;
  }

  setFontSize(fontSize: number): void {
    this.host?.style.setProperty('--dualsubs-font', `${fontSize}px`);
  }

  setSourceLang(sourceLang: string): void {
    this.sourceLang = sourceLang;
    if (this.original) this.original.lang = sourceLang || 'en';
  }

  setNotice(message: string | null): void {
    this.noticeMessage = message;
    if (this.notice) this.notice.textContent = message ?? '';
    this.renderVisibility();
  }

  setStatus(message: string | null): void {
    this.statusMessage = message;
    if (message) {
      this.renderedCueId = null;
      this.original?.replaceChildren();
      if (this.translation) this.translation.textContent = '';
    }
    this.renderVisibility();
  }

  setAdMode(active: boolean): void {
    this.adMode = active;
    this.renderVisibility();
  }

  setCue(cue: Cue | null, translation: string | null): void {
    if (!this.original || !this.translation) return;
    if (this.statusMessage) return;
    if (!cue) {
      this.renderedCueId = null;
      this.renderedTranslation = '';
      this.activeTranslation = null;
      this.original.replaceChildren();
      this.translation.replaceChildren();
      this.renderVisibility();
      return;
    }
    if (this.renderedCueId !== cue.id) {
      this.renderWords(cue.text);
      this.renderedCueId = cue.id;
      this.renderedTranslation = '';
    }
    if (!translation) {
      this.activeTranslation = null;
      if (this.renderedTranslation) {
        this.renderedTranslation = '';
        this.translation.replaceChildren();
      }
      this.renderVisibility();
      return;
    }
    this.activeTranslation = translation;
    if (this.renderedTranslation !== translation) {
      this.renderTranslation(translation);
      this.renderedTranslation = translation;
    }
    this.renderVisibility();
  }

  private renderTranslation(text: string): void {
    if (!this.translation) return;
    const lines = this.sentenceBreaks
      ? text.split('\n').filter((line) => line.trim())
      : [text];
    this.translation.replaceChildren();
    for (const line of lines.length > 0 ? lines : [text]) {
      const block = document.createElement('div');
      block.className = 'sentence';
      block.textContent = line;
      this.translation.append(block);
    }
  }

  private renderWords(sentence: string): void {
    if (!this.original) return;
    const lines = this.sentenceBreaks ? splitCueText(sentence) : [sentence];
    this.original.replaceChildren();
    for (const line of lines.length > 0 ? lines : [sentence]) {
      const block = document.createElement('div');
      block.className = 'sentence';
      this.fillWords(block, line);
      this.original.append(block);
    }
  }

  private fillWords(block: HTMLElement, sentence: string): void {
    for (const token of tokenize(sentence, this.sourceLang)) {
      if (!token.isWord) {
        block.append(document.createTextNode(token.text));
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'word';
      button.textContent = token.text;
      button.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
      });
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        void this.openPopup(token.text, sentence, button);
      });
      block.append(button);
    }
  }

  private async openPopup(
    word: string,
    sentence: string,
    anchor: HTMLElement,
  ): Promise<void> {
    if (
      !this.popup ||
      !this.popupWord ||
      !this.popupMeaning ||
      !this.popupSentence ||
      !this.popupSentenceTr
    )
      return;
    this.handlers.onPause();
    const lookupWord = normalizeLookupWord(word, this.sourceLang) || word;
    const token = ++this.popupToken;
    const sentenceTranslation = this.activeTranslation ?? ja.translating;
    this.popupState = {
      word: lookupWord,
      sentence,
      sentenceTranslation,
      meaning: '',
      token,
    };
    this.popupWord.textContent = word;
    this.popupMeaning.textContent = ja.lookingUp;
    this.popupSentence.textContent = sentence;
    this.popupSentenceTr.textContent = sentenceTranslation;
    if (this.saveButton) {
      this.saveButton.disabled = true;
      this.saveButton.textContent = ja.saveWord;
    }
    this.popup.hidden = false;
    this.placePopup(anchor);

    try {
      const meaning = await this.handlers.onLookup(lookupWord, sentence);
      if (this.popupState?.token !== token) return;
      this.popupState.meaning = meaning;
      this.popupMeaning.textContent = meaning || ja.translateFailed;
      if (this.saveButton) this.saveButton.disabled = !meaning;
    } catch (error) {
      if (this.popupState?.token !== token) return;
      const message =
        error instanceof Error ? error.message : ja.translateFailed;
      this.popupMeaning.textContent = message;
      if (this.saveButton) this.saveButton.disabled = true;
    }
  }

  private placePopup(anchor: HTMLElement): void {
    if (!this.host || !this.popup) return;
    const hostRect = this.host.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    this.popup.style.top = '0px';
    this.popup.style.left = '0px';
    const width = this.popup.offsetWidth;
    const height = this.popup.offsetHeight;
    let top = rect.top - hostRect.top - height - 8;
    if (top < 8) top = rect.bottom - hostRect.top + 8;
    const maxLeft = Math.max(8, hostRect.width - width - 8);
    const left = Math.min(Math.max(8, rect.left - hostRect.left), maxLeft);
    this.popup.style.top = `${top}px`;
    this.popup.style.left = `${left}px`;
  }

  private async saveWord(): Promise<void> {
    if (!this.popupState?.meaning || !this.saveButton) return;
    this.saveButton.disabled = true;
    try {
      await this.handlers.onSave({
        word: this.popupState.word,
        meaning: this.popupState.meaning,
        sentence: this.popupState.sentence,
        sentenceTranslation: this.popupState.sentenceTranslation,
      });
      this.saveButton.textContent = ja.wordSaved;
    } catch (error) {
      this.saveButton.disabled = false;
      this.saveButton.textContent =
        error instanceof Error ? error.message : ja.translateFailed;
    }
  }

  private closePopup(): void {
    if (this.popup) this.popup.hidden = true;
    this.popupState = null;
    this.popupToken += 1;
  }

  private buildPopup(): HTMLDivElement {
    const popup = document.createElement('div');
    popup.className = 'popup';
    popup.hidden = true;
    popup.dataset.testid = 'dualsubs-popup';
    popup.addEventListener('click', (event) => event.stopPropagation());

    const kicker = document.createElement('p');
    kicker.className = 'popup-kicker';
    kicker.textContent = ja.paused;

    const word = document.createElement('p');
    word.className = 'popup-word';
    const meaning = document.createElement('p');
    meaning.className = 'popup-meaning';

    const sentenceBlock = document.createElement('div');
    sentenceBlock.className = 'popup-block';
    const sentenceLabel = document.createElement('span');
    sentenceLabel.className = 'popup-label';
    sentenceLabel.textContent = ja.sentence;
    const sentence = document.createElement('p');
    sentence.className = 'popup-sentence';
    const sentenceTr = document.createElement('p');
    sentenceTr.className = 'popup-sentence-tr';
    sentenceBlock.append(sentenceLabel, sentence, sentenceTr);

    const actions = document.createElement('div');
    actions.className = 'popup-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'save';
    save.textContent = ja.saveWord;
    save.addEventListener('click', () => {
      void this.saveWord();
    });
    const resume = document.createElement('button');
    resume.type = 'button';
    resume.className = 'ghost';
    resume.textContent = ja.resume;
    resume.addEventListener('click', () => this.handlers.onResume());
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'ghost';
    close.textContent = ja.close;
    close.addEventListener('click', () => this.closePopup());
    actions.append(save, resume, close);

    popup.append(kicker, word, meaning, sentenceBlock, actions);
    this.popup = popup;
    this.popupWord = word;
    this.popupMeaning = meaning;
    this.popupSentence = sentence;
    this.popupSentenceTr = sentenceTr;
    this.saveButton = save;
    return popup;
  }

  private renderVisibility(): void {
    if (!this.host || !this.original || !this.translation || !this.status)
      return;
    const showStatus = Boolean(this.statusMessage) && !this.adMode;
    this.status.hidden = !showStatus;
    this.status.textContent = this.statusMessage ?? '';
    const showLines =
      !this.statusMessage && !this.adMode && this.renderedCueId != null;
    this.original.hidden = !showLines;
    this.translation.hidden = !showLines || !this.activeTranslation;
    if (this.notice) {
      this.notice.hidden = !showLines || !this.noticeMessage;
      this.notice.textContent = this.noticeMessage ?? '';
    }
    this.host.hidden = this.adMode;
  }
}
