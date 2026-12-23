// Shared by the content script and the popup.
const DEFAULTS = {
  shorts: true, ai: true, light: true, community: true, subscribed: true,
  autoReport: false, // send every channel you mark to the community list
  username: '', // shown on reports; blank means anonymous
};

// Backup for when a report cannot be sent directly: a pre-filled AiSList form on GitHub.
function reportUrl({ id, name, handle, video }) {
  const url = new URL('https://github.com/Override92/AiSList/issues/new');
  url.searchParams.set('template', 'report-ai-channel.md');
  url.searchParams.set('title', `Add ${handle || name || id} to Blocklist`);
  url.searchParams.set('body', [
    `- Channel: https://www.youtube.com/${handle || 'channel/' + id}`,
    '- Reason (AI voice, generated visuals or scripts, ...): ',
    `- Evidence: ${video ? 'https://www.youtube.com/watch?v=' + video : ''}`,
    '- Confidence level (high or medium): ',
  ].join('\n'));
  return url.href;
}
