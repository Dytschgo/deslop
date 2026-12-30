// Runs inside YouTube's own page, only to read which channel each video card belongs to.
// YouTube keeps that on the card but does not show it everywhere. The answer is written to
// the card as data-yd-src, which lets content.js hide known channels without a lookup.
// The same goes for the video you are watching: its channel and AI badge are on the page already.

(() => {
  const CARDS = 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, yt-lockup-view-model';

  function find(node, key, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 14) return undefined;
    if (node[key]) return node[key];
    for (const k in node) {
      const hit = find(node[k], key, depth + 1);
      if (hit) return hit;
    }
    return undefined;
  }

  function dataOf(el) {
    const raw = el?.rawProps?.data;
    return typeof raw === 'function' ? raw() : raw;
  }

  function sourceOf(card) {
    const inner = card.matches('yt-lockup-view-model') ? card : card.querySelector('yt-lockup-view-model');
    // On the signed-in home page only the card around it has the data.
    const lockup = [dataOf(inner), dataOf(card)?.content?.lockupViewModel].find((l) => l?.contentId);
    let video, owner, name;
    if (lockup?.contentId) {
      video = lockup.contentId;
      owner = find(lockup.metadata, 'browseEndpoint');
      name = find(lockup.metadata, 'metadataRows')?.[0]?.metadataParts?.[0]?.text?.content;
    } else {
      const data = card.data?.content?.videoRenderer || card.data;
      const by = data?.ownerText || data?.longBylineText || data?.shortBylineText;
      video = data?.videoId;
      owner = find(by, 'browseEndpoint');
      name = by?.runs?.[0]?.text;
    }
    if (!video || !/^UC[\w-]{22}$/.test(owner?.browseId || '')) return '';
    let handle = owner.canonicalBaseUrl || '';
    try { handle = decodeURIComponent(handle); } catch {}
    return JSON.stringify([video, owner.browseId, handle.startsWith('/@') ? handle.slice(1) : '', name || '']);
  }

  let lastData;
  function stampWatched() {
    const page = document.querySelector('ytd-watch-flexy');
    if (!page?.data || page.data === lastData) return; // searching it is slow, so only once
    lastData = page.data;
    const video = lastData.currentVideoEndpoint?.watchEndpoint?.videoId;
    const by = find(lastData.contents, 'videoOwnerRenderer');
    const owner = find(by?.navigationEndpoint, 'browseEndpoint');
    if (!video || !/^UC[\w-]{22}$/.test(owner?.browseId || '')) return page.removeAttribute('data-yd-watched');
    let handle = owner.canonicalBaseUrl || '';
    try { handle = decodeURIComponent(handle); } catch {}
    const badges = find(lastData.contents, 'videoPrimaryInfoRenderer')?.badges || [];
    // The badge's short text in the menu languages. It has an info icon, unlike other badges.
    const ai = badges.some(({ metadataBadgeRenderer: b }) => b?.icon?.iconType === 'INFO' && /^(AI|KI|IA)$/.test(b.label));
    page.setAttribute('data-yd-watched', JSON.stringify([video, owner.browseId, handle.startsWith('/@') ? handle.slice(1) : '', by.title?.runs?.[0]?.text || '', ai]));
  }

  function stamp() {
    try { stampWatched(); } catch {}
    for (const card of document.querySelectorAll(CARDS)) {
      if (card.parentElement?.closest(CARDS)) continue;
      let source = '';
      try { source = sourceOf(card); } catch {}
      if ((card.getAttribute('data-yd-src') || '') !== source) card.setAttribute('data-yd-src', source);
    }
  }

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; stamp(); });
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
})();
