// Safe HTML escaping + deterministic SVG avatars + custom friend photo fallback + clown hat overlay

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderAvatar(player, opts = {}) {
  const size = opts.size || 64;
  const clownHat = Boolean(opts.clownHat);
  const color = player.color || "#ffbf26";
  const initials = (player.name || "?")
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const inner = player.avatarUrl
    ? `<img class="avatar-img" src="${escapeHtml(player.avatarUrl)}" alt="${escapeHtml(player.name)}" />`
    : `<div class="avatar-svg" style="--pcolor:${escapeHtml(color)}">
         <span class="avatar-emoji">${escapeHtml(player.emoji || initials)}</span>
         <span class="avatar-initials">${escapeHtml(initials)}</span>
       </div>`;

  const hat = clownHat
    ? `<svg class="clown-hat" viewBox="0 0 64 40" aria-label="Clown Hat">
         <path d="M8 34 L32 4 L56 34 Z" fill="#ff3b6b" stroke="#ffdf5d" stroke-width="3"/>
         <circle cx="32" cy="5" r="5" fill="#ffdf5d"/>
         <circle cx="24" cy="24" r="3" fill="#4ddaff"/>
         <circle cx="40" cy="24" r="3" fill="#6be5a6"/>
         <rect x="6" y="32" width="52" height="6" rx="3" fill="#ffdf5d"/>
       </svg>`
    : "";

  return `<div class="avatar-wrap" style="width:${size}px;height:${size}px;--pcolor:${escapeHtml(color)}">${hat}${inner}</div>`;
}

export function renderModeCover(modeId, accent) {
  const glyphs = {
    campaign: '<path d="M32 10 L44 38 L32 32 L20 38 Z" fill="currentColor"/><circle cx="32" cy="46" r="5" fill="#ff7a45"/>',
    trust: '<circle cx="32" cy="26" r="14" stroke="currentColor" stroke-width="4" fill="none"/><path d="M26 24h4m4 0h4M24 34q8-5 16 0" stroke="currentColor" stroke-width="3" fill="none"/>',
    court: '<path d="M16 42h32M22 24l12-10 8 10-12 10zM34 30l12 12" stroke="currentColor" stroke-width="4" fill="none" stroke-linecap="round"/>',
    therapy: '<path d="M32 44 C14 32 12 16 22 14 C27 13 30 17 32 21 C34 17 37 13 42 14 C52 16 50 32 32 44 Z" fill="currentColor"/>',
    imposter: '<circle cx="26" cy="26" r="11" stroke="currentColor" stroke-width="4" fill="none"/><path d="M34 34 L46 46" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  };
  return `<div class="mode-cover" style="--accent:${escapeHtml(accent)}">
    <svg viewBox="0 0 64 56" width="64" height="56" aria-hidden="true">${glyphs[modeId] || glyphs.campaign}</svg>
  </div>`;
}
