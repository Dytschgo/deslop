// Shared by the content script and the popup.
const DEFAULTS = { shorts: true, ai: true, light: true, community: true, subscribed: true };

// AiSList's own form. Deslop only links to it: nothing about the channel is added to the address.
const REPORT_FORM = 'https://github.com/Override92/AiSList/issues/new?template=report-ai-channel.md';
