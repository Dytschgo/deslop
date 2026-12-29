// Runs inside Instagram's own page, only to read what Instagram already sent for the posts on
// it: the account, the caption, the AI label and whether you follow the account. Nothing is
// requested or changed. content.js gets the result as an event.

(() => {
  const posts = new Map(); // post id -> what content.js needs
  let fresh = [];

  const send = (list) => {
    if (list.length) document.dispatchEvent(new CustomEvent('deslop-posts', { detail: JSON.stringify(list) }));
  };

  function isAi(post, user) {
    const label = post.ai_label_info;
    if (label && !/^none$/i.test(label.gen_ai_detection_method || '')) return true;
    return user.aigm_account_label_info?.is_enabled === true; // the whole account is labelled
  }

  function note(post) {
    const user = post.user || post.owner;
    const id = String(post.pk ?? '');
    const account = String(user?.pk ?? user?.id ?? '');
    if (!/^\d+$/.test(id) || !/^\d+$/.test(account)) return;
    const before = posts.get(id);
    const known = {
      id,
      code: post.code,
      account,
      user: user.username || before?.user || '',
      // Some answers leave parts out, so do not forget what an earlier one said.
      text: post.caption?.text ?? before?.text ?? '',
      ai: isAi(post, user) || (!('ai_label_info' in post) && !!before?.ai),
      reel: post.product_type === 'clips' || (!post.product_type && !!before?.reel),
      followed: user.friendship_status?.following ?? before?.followed ?? false,
    };
    posts.set(id, known);
    fresh.push(known);
  }

  function walk(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 40) return;
    if (typeof node.code === 'string' && node.pk && (node.user || node.owner)) note(node);
    for (const key in node) walk(node[key], depth + 1);
  }

  function read(text) {
    if (typeof text !== 'string' || !text.includes('"code"')) return;
    // Usually one JSON value, sometimes one per line.
    for (const part of [text.replace(/^for \(;;\);/, '')].flatMap((t) => { try { return [JSON.parse(t)]; } catch { return t.split('\n'); } })) {
      try { walk(typeof part === 'string' ? JSON.parse(part) : part); } catch {}
    }
    send(fresh);
    fresh = [];
  }

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (...args) {
    // Registered before Instagram's own listeners, so posts are known before they are drawn.
    this.addEventListener('load', () => {
      try {
        if (this.responseType === '' || this.responseType === 'text') read(this.responseText);
      } catch {}
    }, { once: true });
    return open.apply(this, args);
  };

  // The first posts come inside the page itself.
  const done = new WeakSet();
  function readScripts() {
    for (const script of document.querySelectorAll('script[type="application/json"]')) {
      if (done.has(script)) continue;
      done.add(script);
      read(script.textContent);
    }
  }
  const watcher = new MutationObserver(readScripts);
  watcher.observe(document, { childList: true, subtree: true });
  addEventListener('load', () => { readScripts(); watcher.disconnect(); });

  document.addEventListener('deslop-ready', () => send([...posts.values()]));
})();
