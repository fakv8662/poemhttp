(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const page = document.body.dataset.page;

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    const minutes = Math.floor(total / 60);
    const remainder = String(total % 60).padStart(2, '0');
    return `${minutes}:${remainder}`;
  }

  function safeImageUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    const path = value.trim();
    if (/^(https?:|data:image\/|blob:)/i.test(path)) return path;
    if (path.startsWith('/')) return path;
    if (path.startsWith('static/')) return `/${path}`;
    if (path.startsWith('assets/')) return `/${path}`;
    return `/assets/${path.replace(/^\.\//, '')}`;
  }

  async function fetchJson(url) {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      let message = `Ошибка ${response.status}`;
      try {
        const body = await response.json();
        message = body.detail || message;
      } catch (_) { /* Ответ не JSON — оставляем статус. */ }
      throw new Error(message);
    }
    return response.json();
  }

  function initCatalog() {
    const list = $('#poem-list');
    const search = $('#poem-search');
    const count = $('#poem-count');
    const empty = $('#empty-state');
    const error = $('#catalog-error');
    const retry = $('#retry-catalog');
    let poems = [];

    function render() {
      const query = search.value.trim().toLocaleLowerCase('ru');
      const filtered = poems.filter((poem) => poem.title.toLocaleLowerCase('ru').includes(query));
      list.replaceChildren();
      empty.hidden = filtered.length !== 0;
      count.textContent = `${filtered.length} ${pluralize(filtered.length, ['произведение', 'произведения', 'произведений'])}`;

      filtered.forEach((poem, index) => {
        const link = document.createElement('a');
        link.className = 'poem-row';
        link.href = `/poem/${encodeURIComponent(poem.id)}`;

        const number = document.createElement('span');
        number.className = 'poem-number';
        number.textContent = String(index + 1).padStart(2, '0');

        const title = document.createElement('span');
        title.className = 'poem-name';
        title.textContent = poem.title;

        const action = document.createElement('span');
        action.className = 'poem-action';
        action.setAttribute('aria-hidden', 'true');
        action.textContent = '↗';

        link.append(number, title, action);
        list.append(link);
      });
    }

    function pluralize(value, words) {
      const mod10 = value % 10;
      const mod100 = value % 100;
      if (mod10 === 1 && mod100 !== 11) return words[0];
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return words[1];
      return words[2];
    }

    async function load() {
      error.hidden = true;
      empty.hidden = true;
      list.innerHTML = '<div class="loading-row"><span class="loading-mark"></span> Загружаем библиотеку</div>';
      try {
        const data = await fetchJson('/poem');
        if (Array.isArray(data)) {
          poems = data.map((item) => ({ id: item.id, title: item.name ?? item.title ?? `Стихотворение ${item.id}` }));
        } else if (data && typeof data === 'object') {
          poems = Object.entries(data).map(([id, title]) => ({ id, title: String(title) }));
        } else {
          throw new Error('Сервер вернул неожиданный формат списка.');
        }
        poems.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
        render();
      } catch (err) {
        list.replaceChildren();
        error.hidden = false;
        $('#catalog-error-message').textContent = err.message;
        count.textContent = '—';
      }
    }

    search.addEventListener('input', render);
    retry.addEventListener('click', load);
    document.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        search.focus();
      }
      if (event.key === 'Escape' && document.activeElement === search) {
        search.value = '';
        render();
        search.blur();
      }
    });
    load();
  }

  function initReader() {
    const poemId = document.body.dataset.poemId;
    const audio = $('#audio');
    const listenButton = $('#listen-button');
    const listenLabel = $('#listen-label');
    const hint = $('#experience-hint');
    const playButton = $('#play-button');
    const playIcon = $('.play-icon');
    const pauseIcon = $('.pause-icon');
    const progress = $('#progress-range');
    const currentTime = $('#current-time');
    const duration = $('#duration');
    const playerStatus = $('#player-status');
    const bottomPlayer = $('#bottom-player');
    const stage = $('#experience');
    const stageBackdrop = $('#stage-backdrop');
    const stageText = $('#stage-text');
    const stageKicker = $('#stage-kicker');
    const progressFill = $('#experience-progress-fill');
    const partsList = $('#parts-list');
    const wordsButton = $('#words-button');
    const wordsOverlay = $('#words-overlay');
    const countdown = $('#countdown');
    const quoteNote = $('#quote-note');
    const quotePreview = $('#quote-preview');
    const quoteOverlay = $('#quote-overlay');
    const quoteFull = $('#quote-full');
    const quoteOpen = $('#quote-open');

    const requiredNodes = {
      audio, listenButton, listenLabel, hint, playButton, progress, currentTime,
      duration, playerStatus, bottomPlayer, stage, stageBackdrop, stageText,
      stageKicker, progressFill, partsList, wordsButton, wordsOverlay, countdown,
      quoteNote, quotePreview, quoteOverlay, quoteFull, quoteOpen,
    };
    const missingNodes = Object.entries(requiredNodes).filter(([, node]) => !node).map(([name]) => name);
    if (missingNodes.length) {
      console.error('[PoemHTTP] В HTML отсутствуют обязательные элементы:', missingNodes);
      const errorMessage = $('#reader-error-message');
      const errorOverlay = $('#reader-error');
      if (errorMessage) errorMessage.textContent = `Не найдены элементы страницы: ${missingNodes.join(', ')}`;
      if (errorOverlay) errorOverlay.hidden = false;
      return;
    }

    let parts = [];
    let activePart = -1;
    let countdownTimer = null;
    let animationFrame = null;
    let started = false;
    let stageImage = document.createElement('img');
    stageImage.className = 'experience-image';
    stageImage.alt = '';
    stageImage.decoding = 'async';
    stageBackdrop.append(stageImage);

    function setPlaying(playing) {
      playButton.classList.toggle('is-playing', playing);
      playButton.setAttribute('aria-label', playing ? 'Пауза' : 'Продолжить');
      playIcon.hidden = playing;
      pauseIcon.hidden = !playing;
      playerStatus.textContent = playing ? 'Сейчас звучит' : 'Воспроизведение приостановлено';
    }

    function closeWords() {
      wordsOverlay.hidden = true;
      wordsButton.setAttribute('aria-expanded', 'false');
    }

    function openWords() {
      wordsOverlay.hidden = false;
      wordsButton.setAttribute('aria-expanded', 'true');
      $('#words-close').focus();
    }

    function closeQuote() {
      quoteOverlay.hidden = true;
    }

    function openQuote() {
      if (!quoteFull.textContent.trim()) return;
      quoteOverlay.hidden = false;
      $('#quote-close').focus();
    }

    function makePart(part, index) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'word-part';
      button.dataset.index = String(index);
      const time = document.createElement('span');
      time.className = 'word-part-time';
      time.textContent = formatTime(Number(part.tick));
      const text = document.createElement('span');
      text.className = 'word-part-text';
      text.textContent = part.text ?? '';
      button.append(time, text);
      button.addEventListener('click', () => {
        if (!started) return;
        audio.currentTime = Math.max(0, Number(part.tick));
        if (audio.paused) audio.play().catch(() => {});
        closeWords();
        updateProgress();
      });
      return button;
    }

    function showPart(index) {
      if (index === activePart) return;
      activePart = index;
      if (index < 0 || !parts[index]) {
        stageText.textContent = '';
        quoteNote.hidden = true;
        quoteFull.textContent = '';
        stageKicker.textContent = 'ТЕКСТ · ГОЛОС · ОБРАЗ';
        stage.classList.remove('has-image');
        stageImage.removeAttribute('src');
        return;
      }
      const part = parts[index];
      stageText.classList.remove('text-enter');
      void stageText.offsetWidth;
      stageText.textContent = part.text ?? '';
      stageText.classList.add('text-enter');
      const quote = typeof part.quote === 'string' ? part.quote.trim() : '';
      quoteNote.hidden = !quote;
      quotePreview.textContent = quote.length > 150 ? `${quote.slice(0, 150).trimEnd()}…` : quote;
      quoteFull.textContent = quote;
      stageKicker.textContent = `${String(index + 1).padStart(2, '0')} / ${String(parts.length).padStart(2, '0')}`;
      const imageUrl = safeImageUrl(part.img);
      if (!imageUrl) {
        stage.classList.remove('has-image');
        stageImage.removeAttribute('src');
        return;
      }
      if (stageImage.getAttribute('src') === imageUrl) {
        stage.classList.add('has-image');
        return;
      }
      const requestedIndex = index;
      const preload = new Image();
      preload.onload = () => {
        if (activePart !== requestedIndex) return;
        stageImage.src = imageUrl;
        stage.classList.add('has-image');
      };
      preload.onerror = () => {
        if (activePart === requestedIndex) stage.classList.remove('has-image');
      };
      preload.src = imageUrl;
    }

    function syncActivePart() {
      const now = Number(audio.currentTime) || 0;
      let next = -1;
      for (let i = 0; i < parts.length; i += 1) {
        if (Number(parts[i].tick) <= now) next = i;
        else break;
      }
      showPart(next);
      partsList.querySelectorAll('.word-part').forEach((row, i) => {
        row.classList.toggle('is-active', i === next);
      });
    }

    function updateProgress() {
      const now = Number(audio.currentTime) || 0;
      const total = Number(audio.duration) || 0;
      currentTime.textContent = formatTime(now);
      if (Number.isFinite(total) && total > 0) {
        duration.textContent = formatTime(total);
        progress.value = String(Math.round((now / total) * 1000));
        progressFill.style.transform = `scaleX(${Math.max(0, Math.min(1, now / total))})`;
      }
      syncActivePart();
    }

    function playbackFrame() {
      updateProgress();
      if (!audio.paused && !audio.ended) animationFrame = requestAnimationFrame(playbackFrame);
      else animationFrame = null;
    }

    async function beginListening() {
      if (started || listenButton.disabled) return;
      started = true;
      bottomPlayer.hidden = false;
      listenButton.hidden = true;
      hint.hidden = true;
      stage.classList.add('is-counting');
      let remaining = 3;
      countdown.hidden = false;
      countdown.textContent = String(remaining);
      playerStatus.textContent = 'Начинаем через 3 секунды…';
      countdownTimer = window.setInterval(async () => {
        remaining -= 1;
        if (remaining > 0) {
          countdown.textContent = String(remaining);
          playerStatus.textContent = `Начинаем через ${remaining} секунды…`;
          return;
        }
        window.clearInterval(countdownTimer);
        countdown.hidden = true;
        stage.classList.remove('is-counting');
        try {
          await audio.play();
          playerStatus.textContent = 'Сейчас звучит';
        } catch (_) {
          started = false;
          listenButton.hidden = false;
          hint.hidden = false;
          bottomPlayer.hidden = true;
          hint.textContent = 'Браузер не разрешил воспроизведение. Нажмите «Слушать» ещё раз.';
          stage.classList.remove('is-counting');
        }
      }, 1000);
    }

    async function load() {
      try {
        const [poemList, lyrics] = await Promise.all([
          fetchJson('/poem'),
          fetchJson(`/read/${encodeURIComponent(poemId)}`),
        ]);
        let title = '';
        if (Array.isArray(poemList)) {
          const found = poemList.find((item) => String(item.id) === String(poemId));
          title = found?.name || found?.title || '';
        } else if (poemList && typeof poemList === 'object') {
          title = poemList[poemId] || '';
        }
        const shownTitle = title || `Стихотворение № ${poemId}`;
        $('#poem-title').textContent = shownTitle;
        document.title = `${shownTitle} — Поэмы`;

        const rawParts = Array.isArray(lyrics)
          ? lyrics
          : (Array.isArray(lyrics?.parts)
            ? lyrics.parts
            : (Array.isArray(lyrics?.data?.parts) ? lyrics.data.parts : []));
        parts = rawParts
          .map((part) => ({
            ...part,
            tick: Number(part.tick ?? part.time ?? part.seconds),
            img: part.img ?? part.image ?? part.image_url ?? '',
            text: part.text ?? part.word ?? part.content ?? '',
            quote: part.quote ?? '',
          }))
          .filter((part) => Number.isFinite(part.tick) && part.tick >= 0)
          .sort((a, b) => a.tick - b.tick);
        partsList.replaceChildren();
        if (!parts.length) {
          const empty = document.createElement('p');
          empty.className = 'words-loading';
          empty.textContent = 'В этом произведении пока нет фрагментов текста.';
          partsList.append(empty);
        } else {
          parts.forEach((part, index) => partsList.append(makePart(part, index)));
        }
        audio.src = `/audio/${encodeURIComponent(poemId)}`;
        audio.load();
      } catch (error) {
        console.error('[PoemHTTP] Не удалось загрузить стихотворение:', error);
        const errorMessage = $('#reader-error-message');
        const errorOverlay = $('#reader-error');
        if (errorMessage) errorMessage.textContent = error?.message || 'Неизвестная ошибка загрузки.';
        if (errorOverlay) errorOverlay.hidden = false;
        if (listenButton) listenButton.disabled = true;
        if (listenLabel) listenLabel.textContent = 'Не удалось загрузить';
        if (hint) hint.textContent = 'Проверьте доступность данных стихотворения.';
      }
    }

    listenButton.addEventListener('click', beginListening);
    playButton.addEventListener('click', () => {
      if (!started) return;
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
    });
    wordsButton.addEventListener('click', openWords);
    quoteOpen.addEventListener('click', openQuote);
    $('#quote-close').addEventListener('click', closeQuote);
    $('#quote-backdrop').addEventListener('click', closeQuote);
    $('#words-close').addEventListener('click', closeWords);
    $('#words-backdrop').addEventListener('click', closeWords);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !wordsOverlay.hidden) closeWords();
      if (event.key === 'Escape' && !quoteOverlay.hidden) closeQuote();
    });

    audio.addEventListener('play', () => {
      setPlaying(true);
      if (animationFrame === null) animationFrame = requestAnimationFrame(playbackFrame);
    });
    audio.addEventListener('pause', () => {
      setPlaying(false);
      if (animationFrame !== null) cancelAnimationFrame(animationFrame);
      animationFrame = null;
      updateProgress();
    });
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('loadedmetadata', () => {
      duration.textContent = formatTime(audio.duration);
      progress.disabled = false;
      playButton.disabled = false;
      listenButton.disabled = false;
      listenLabel.textContent = 'Слушать';
      hint.textContent = 'Нажмите, чтобы начать прослушивание';
      playerStatus.textContent = 'Запись готова к воспроизведению';
    });
    audio.addEventListener('ended', () => {
      setPlaying(false);
      updateProgress();
      listenButton.hidden = false;
      listenButton.disabled = false;
      listenLabel.textContent = 'Прослушать ещё раз';
      hint.hidden = false;
      hint.textContent = 'Запись завершена';
      bottomPlayer.hidden = false;
      started = false;
    });
    audio.addEventListener('error', () => {
      listenButton.disabled = true;
      listenLabel.textContent = 'Аудио недоступно';
      hint.textContent = 'Не удалось загрузить аудиозапись';
      playerStatus.textContent = 'Запись пока недоступна';
    });
    progress.addEventListener('input', () => {
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
      currentTime.textContent = formatTime((Number(progress.value) / 1000) * audio.duration);
    });
    progress.addEventListener('change', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = (Number(progress.value) / 1000) * audio.duration;
        updateProgress();
      }
    });
    load();
  }

  if (page === 'catalog') initCatalog();
  if (page === 'reader') initReader();
})();
